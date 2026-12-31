import { createServer, type AddressInfo, type Socket } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closePools, connect, isNeon, pgSql, type PgPool } from './sql';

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

/**
 * The smallest Postgres: it lets everyone in, and finishes each statement with no rows. It closes
 * the connection, with no answer, on a statement with `lost`.
 */
async function tinyPostgres() {
  const sockets: Socket[] = [];
  const message = (type: string, body: Buffer) => {
    const size = Buffer.alloc(4);
    size.writeInt32BE(body.length + 4);
    return Buffer.concat([Buffer.from(type), size, body]);
  };
  const ready = message('Z', Buffer.from('I'));
  const server = createServer((socket) => {
    sockets.push(socket);
    socket.on('error', () => {});
    socket.once('data', () => {
      socket.write(Buffer.concat([message('R', Buffer.alloc(4)), ready]));
      socket.on('data', (data) => {
        if (data.includes('lost')) socket.destroy();
        else if (data.toString('latin1', 0, 1) === 'Q')
          socket.write(
            Buffer.concat([message('C', Buffer.from('SELECT 0\0')), ready]),
          );
      });
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  return { server, sockets, url: `postgresql://u:p@127.0.0.1:${port}/db` };
}

// An `error` event that nobody hears stops Node. Vitest hears it, and fails the run.
describe('a connection that Postgres closes', () => {
  afterEach(() => vi.restoreAllMocks());

  it('does not stop the server when it is idle: the next query gets a new one', async () => {
    const heard = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { server, sockets, url } = await tinyPostgres();
    const sql = connect(url);
    await sql.query('select 1');
    sockets[0]!.destroy();
    await vi.waitFor(() => expect(heard).toHaveBeenCalledTimes(1));
    expect(await sql.query('select 1')).toEqual([]);
    expect(sockets).toHaveLength(2);
    await closePools();
    server.close();
  });

  it('does not stop the server in a transaction: the caller gets the error', async () => {
    const { server, sockets, url } = await tinyPostgres();
    const sql = connect(url);
    await expect(
      sql.transaction([sql.query('select 1'), sql.query('select lost')]),
    ).rejects.toThrow();
    expect(await sql.query('select 1')).toEqual([]);
    expect(sockets).toHaveLength(2);
    server.close();
  });
});
