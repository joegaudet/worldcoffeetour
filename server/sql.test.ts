import { describe, expect, it } from 'vitest';
import { isNeon, pgSql, type PgPool } from './sql';

/** A pg Pool in memory: it records each statement and gives one row back. */
function fakePool(fail?: string) {
  const log: string[] = [];
  const run = (text: string, values: unknown[] = []) => {
    log.push(values.length ? `${text} ${JSON.stringify(values)}` : text);
    return text === fail
      ? Promise.reject(new Error('boom'))
      : Promise.resolve({ rows: [{ text }] });
  };
  const pool: PgPool = {
    query: run,
    connect: () =>
      Promise.resolve({ query: run, release: () => log.push('release') }),
  };
  return { pool, log };
}

describe('the Postgres adapter', () => {
  it('chooses Neon only for a host of neon.tech', () => {
    expect(
      isNeon('postgresql://u:p@ep-cool-1.us-east-2.aws.neon.tech/db'),
    ).toBe(true);
    expect(
      isNeon('postgresql://u:p@postgres.railway.internal:5432/railway'),
    ).toBe(false);
    expect(isNeon('postgresql://u:p@neon.tech.example.com/db')).toBe(false);
  });

  it('makes $n parameters from a tagged template, and runs it only when awaited', async () => {
    const { pool, log } = fakePool();
    const sql = pgSql(pool);
    const query = sql`select * from posts where id = ${'a'} and status = ${'draft'}`;
    expect(log).toEqual([]);
    expect(await query).toEqual([
      { text: 'select * from posts where id = $1 and status = $2' },
    ]);
    expect(log).toEqual([
      'select * from posts where id = $1 and status = $2 ["a","draft"]',
    ]);
  });

  it('gives the rows of a query with parameters', async () => {
    const { pool, log } = fakePool();
    expect(await pgSql(pool).query('select $1::int', [1])).toEqual([
      { text: 'select $1::int' },
    ]);
    expect(log).toEqual(['select $1::int [1]']);
  });

  it('runs a transaction on one client, between begin and commit', async () => {
    const { pool, log } = fakePool();
    const sql = pgSql(pool);
    const results = await sql.transaction([
      sql`update photos set position = ${1}`,
      sql.query('delete from photos'),
    ]);
    expect(results).toHaveLength(2);
    expect(log).toEqual([
      'begin',
      'update photos set position = $1 [1]',
      'delete from photos',
      'commit',
      'release',
    ]);
  });

  it('rolls back a failed transaction, and gives the error', async () => {
    const { pool, log } = fakePool('delete from photos');
    const sql = pgSql(pool);
    await expect(
      sql.transaction([sql.query('select 1'), sql.query('delete from photos')]),
    ).rejects.toThrow('boom');
    expect(log).toEqual([
      'begin',
      'select 1',
      'delete from photos',
      'rollback',
      'release',
    ]);
  });
});
