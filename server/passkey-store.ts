// The passkeys of the studio sign-in, on Neon or in memory. Each key belongs to one user.
import { neon } from '@neondatabase/serverless';

export interface Passkey {
  /** The credential id, base64url. */
  id: string;
  /** The studio user of the key (server/users-store.ts). */
  userId: string;
  publicKey: Uint8Array<ArrayBuffer>;
  /** The signature counter. Synced passkeys (1Password, iCloud) always report 0. */
  counter: number;
  transports: string[];
  createdAt: string;
  lastUsedAt: string | null;
}

export interface PasskeyStore {
  /** The keys of one user. */
  all(userId: string): Promise<Passkey[]>;
  get(id: string): Promise<Passkey | null>;
  add(
    key: Pick<
      Passkey,
      'id' | 'userId' | 'publicKey' | 'counter' | 'transports'
    >,
  ): Promise<void>;
  /** Records a sign-in with the key, and its new counter. */
  used(id: string, counter: number): Promise<void>;
  /** Gives false when the user has no key with this id. */
  remove(id: string, userId: string): Promise<boolean>;
}

type Row = Record<string, unknown>;
const iso = (value: unknown): string | null => {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return new Date(value).toISOString();
  return null;
};

/** bytea comes back from the HTTP driver as "\x…" hex text. */
const bytes = (value: unknown): Uint8Array<ArrayBuffer> => {
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (typeof value === 'string')
    return Uint8Array.from(Buffer.from(value.replace(/^\\x/, ''), 'hex'));
  throw new Error('A passkey has no public key');
};

const toPasskey = (row: Row): Passkey => ({
  id: String(row['id']),
  userId: String(row['user_id']),
  publicKey: bytes(row['public_key']),
  counter: Number(row['counter']),
  transports: Array.isArray(row['transports'])
    ? row['transports'].map(String)
    : [],
  createdAt: iso(row['created_at'])!,
  lastUsedAt: iso(row['last_used_at']),
});

export function neonPasskeys(databaseUrl: string): PasskeyStore {
  const sql = neon(databaseUrl);
  return {
    async all(userId) {
      return (
        await sql`select * from studio_passkeys where user_id = ${userId} order by created_at`
      ).map(toPasskey);
    },
    async get(id) {
      const [row] = await sql`select * from studio_passkeys where id = ${id}`;
      return row ? toPasskey(row) : null;
    },
    async add({ id, userId, publicKey, counter, transports }) {
      const hex = `\\x${Buffer.from(publicKey).toString('hex')}`;
      await sql`
        insert into studio_passkeys (id, user_id, public_key, counter, transports)
        values (${id}, ${userId}, ${hex}::bytea, ${counter}, ${transports})`;
    },
    async used(id, counter) {
      await sql`update studio_passkeys set counter = ${counter}, last_used_at = now() where id = ${id}`;
    },
    async remove(id, userId) {
      const rows =
        await sql`delete from studio_passkeys where id = ${id} and user_id = ${userId} returning id`;
      return rows.length > 0;
    },
  };
}

export function memoryPasskeys(initial: Passkey[] = []): PasskeyStore {
  const keys = initial.map((k) => ({ ...k }));
  return {
    all: (userId) =>
      Promise.resolve(
        keys.filter((k) => k.userId === userId).map((k) => ({ ...k })),
      ),
    get: (id) => Promise.resolve(keys.find((k) => k.id === id) ?? null),
    add(key) {
      keys.push({
        ...key,
        createdAt: new Date().toISOString(),
        lastUsedAt: null,
      });
      return Promise.resolve();
    },
    used(id, counter) {
      const key = keys.find((k) => k.id === id);
      if (key)
        Object.assign(key, { counter, lastUsedAt: new Date().toISOString() });
      return Promise.resolve();
    },
    remove(id, userId) {
      const i = keys.findIndex((k) => k.id === id && k.userId === userId);
      if (i >= 0) keys.splice(i, 1);
      return Promise.resolve(i >= 0);
    },
  };
}
