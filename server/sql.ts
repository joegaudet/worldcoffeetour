// One Postgres client for the stores and the scripts. A Neon URL (host *.neon.tech) uses the Neon
// HTTP driver, as on Vercel. Any other URL (Railway Postgres) uses a pg Pool with the same shape:
// the `sql` tag, `sql.query` and `sql.transaction`. A query runs only when it is awaited, so a
// transaction can take the queries before they run, as with Neon.
// Plain TypeScript with erasable types only: scripts/migrate.mjs imports this file in Node.
import { neon, type NeonQueryPromise } from '@neondatabase/serverless';
import pg from 'pg';

export type Row = Record<string, unknown>;

export interface Sql {
  (strings: TemplateStringsArray, ...values: unknown[]): Promise<Row[]>;
  query(text: string, values?: unknown[]): Promise<Row[]>;
  /** The queries must come from the same `sql`, and must not be awaited before. */
  transaction(queries: Promise<Row[]>[]): Promise<Row[][]>;
}

type Run = (text: string, values?: unknown[]) => Promise<{ rows: Row[] }>;

/** The part of a pg Pool that the adapter uses. The tests give a fake. */
export interface PgPool {
  query: Run;
  connect(): Promise<{ query: Run; release(): void }>;
}

export const isNeon = (url: string) =>
  new URL(url).hostname.endsWith('.neon.tech');

/** A query that runs one time, at the first `then`. */
class PgQuery implements Promise<Row[]> {
  readonly [Symbol.toStringTag] = 'PgQuery';
  #pool: PgPool;
  #result: Promise<Row[]> | undefined;
  text: string;
  values: unknown[];
  constructor(pool: PgPool, text: string, values: unknown[]) {
    this.#pool = pool;
    this.text = text;
    this.values = values;
  }
  then<A = Row[], B = never>(
    ok?: ((rows: Row[]) => A | PromiseLike<A>) | null,
    fail?: ((error: unknown) => B | PromiseLike<B>) | null,
  ): Promise<A | B> {
    this.#result ??= this.#pool
      .query(this.text, this.values)
      .then((r) => r.rows);
    return this.#result.then(ok, fail);
  }
  catch<B = never>(fail?: ((error: unknown) => B | PromiseLike<B>) | null) {
    return this.then(undefined, fail);
  }
  finally(done?: (() => void) | null) {
    return this.then().finally(done);
  }
}

export function pgSql(pool: PgPool): Sql {
  const sql = (strings: TemplateStringsArray, ...values: unknown[]) =>
    new PgQuery(
      pool,
      strings.reduce((text, part, i) => `${text}$${i}${part}`),
      values,
    );
  sql.query = (text: string, values: unknown[] = []) =>
    new PgQuery(pool, text, values);
  sql.transaction = async (queries: Promise<Row[]>[]) => {
    const client = await pool.connect();
    try {
      await client.query('begin');
      const results: Row[][] = [];
      for (const q of queries) {
        if (!(q instanceof PgQuery))
          throw new Error('A transaction takes queries of the same sql.');
        results.push((await client.query(q.text, q.values)).rows);
      }
      await client.query('commit');
      return results;
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  };
  return sql;
}

// One pool for each URL: each store calls `connect`.
const pools = new Map<string, pg.Pool>();

/** All the pools, for a graceful shutdown (server/node.ts). */
export const closePools = () =>
  Promise.all([...pools.values()].map((pool) => pool.end()));

export function connect(url: string): Sql {
  if (isNeon(url)) {
    const sql = neon(url);
    return Object.assign(
      (strings: TemplateStringsArray, ...values: unknown[]) =>
        sql(strings, ...values),
      {
        query: (text: string, values?: unknown[]) => sql.query(text, values),
        // Neon refuses a query that is not its own, as pgSql does.
        transaction: (queries: Promise<Row[]>[]) =>
          sql.transaction(queries as NeonQueryPromise<false, false>[]),
      },
    );
  }
  let pool = pools.get(url);
  if (!pool) pools.set(url, (pool = newPool(url)));
  return pgSql(pool);
}

/** Postgres can close a connection at any time. An `error` event that nobody hears stops Node. */
function newPool(url: string) {
  const pool = new pg.Pool({ connectionString: url });
  // The pool drops the idle connection. Only the message: the error has the password in it.
  pool.on('error', (error) =>
    console.error('Postgres closed an idle connection:', error.message),
  );
  // The pool does not listen in a transaction. The query of the caller gives the error.
  pool.on('connect', (client) => client.on('error', () => {}));
  return pool;
}
