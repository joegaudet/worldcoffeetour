// The users of the studio and their roles, on Neon or in memory (db/migrations/006_users.sql).
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { neon } from '@neondatabase/serverless';
import type { Role } from './studio-policy';

export interface StudioUser {
  id: string;
  /** The sign-in name, in lower case. */
  username: string;
  name: string | null;
  role: Role;
  createdAt: string;
}

export interface NewUser {
  username: string;
  name: string | null;
  role: Role;
  passwordHash: string;
}

export interface UsersStore {
  all(): Promise<StudioUser[]>;
  get(id: string): Promise<StudioUser | null>;
  /** With the password hash, for the sign-in. Null when no user has the name. */
  byUsername(
    username: string,
  ): Promise<(StudioUser & { passwordHash: string | null }) | null>;
  /** Throws `UsernameTaken`. */
  add(user: NewUser): Promise<StudioUser>;
  /** Null when no user has the id. Throws `LastOwner` when it would demote the last owner. */
  setRole(id: string, role: Role): Promise<StudioUser | null>;
  /**
   * Removes the user and the passkeys of the user. False when no user has the id. Throws
   * `LastOwner` when the user is the last owner.
   */
  remove(id: string): Promise<boolean>;
  /**
   * The user of a session cookie, and the session epoch of the user. A cookie with another
   * epoch is old: a password change or a sign-out everywhere ended it.
   */
  session(id: string): Promise<{ user: StudioUser; epoch: number } | null>;
  /** Sets a new password hash, and ends all the sessions of the user (a new epoch). */
  setPassword(id: string, passwordHash: string): Promise<void>;
  /** Ends all the sessions of the user (a new epoch). */
  endSessions(id: string): Promise<void>;
}

/** The shortest password that the studio takes. */
export const MIN_PASSWORD = 12;

/** The first owner. He signs in with STUDIO_PASSWORD while he has no password hash. */
export const FIRST_OWNER = 'joe';

/** The change would leave the studio with no owner. */
export class LastOwner extends Error {
  constructor() {
    super('The studio needs one owner at least.');
  }
}

export class UsernameTaken extends Error {
  constructor(username: string) {
    super(`The user name "${username}" is taken.`);
  }
}

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  length: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

/** The cost of a new hash: about 128 MiB of memory and a few hundred ms for each check. */
const COST = { N: 2 ** 17, r: 8, p: 1 };
const MAXMEM = 256 * 1024 * 1024;

/**
 * A hash of a random password that nobody knows, at the same cost. The sign-in checks it when
 * the user does not exist, so the answer takes the same time.
 */
export const DUMMY_HASH =
  'scrypt$131072$8$1$6QJhduwwbK_gM8TCJQRzlw$MN2rdnxR4GI5bIOWH61X3ND91TAgIYWj-te2YAVT_DM';

/** `scrypt$N$r$p$<salt>$<hash>`, base64url. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 32, {
    ...COST,
    maxmem: MAXMEM,
  });
  return `scrypt$${COST.N}$${COST.r}$${COST.p}$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

export async function checkPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const parts = stored.split('$');
  const [kind, n, r, p, salt, hash] = parts;
  const [N, R, P] = [Number(n), Number(r), Number(p)];
  if (
    parts.length !== 6 ||
    kind !== 'scrypt' ||
    !salt ||
    !hash ||
    !Number.isInteger(N) ||
    !Number.isInteger(R) ||
    !Number.isInteger(P) ||
    128 * N * R > MAXMEM
  )
    return false;
  const expected = Buffer.from(hash, 'base64url');
  const actual = await scryptAsync(
    password,
    Buffer.from(salt, 'base64url'),
    expected.length,
    { N, r: R, p: P, maxmem: MAXMEM },
  );
  return timingSafeEqual(actual, expected);
}

type Row = Record<string, unknown>;
const toUser = (r: Row): StudioUser => ({
  id: String(r['id']),
  username: String(r['username']),
  name: typeof r['name'] === 'string' ? r['name'] : null,
  role: r['role'] as Role,
  createdAt: new Date(r['created_at'] as string).toISOString(),
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function neonUsers(databaseUrl: string): UsersStore {
  const sql = neon(databaseUrl);
  return {
    async all() {
      return (await sql`select * from users order by created_at`).map(toUser);
    },
    async get(id) {
      if (!UUID.test(id)) return null;
      const [row] = await sql`select * from users where id = ${id}`;
      return row ? toUser(row) : null;
    },
    async byUsername(username) {
      const [row] = await sql`select * from users where username = ${username}`;
      return row
        ? {
            ...toUser(row),
            passwordHash:
              row['password_hash'] == null
                ? null
                : String(row['password_hash']),
          }
        : null;
    },
    async add({ username, name, role, passwordHash }) {
      try {
        const [row] = await sql`
          insert into users (username, name, role, password_hash)
          values (${username}, ${name}, ${role}, ${passwordHash}) returning *`;
        return toUser(row!);
      } catch (error) {
        if ((error as { code?: string }).code === '23505')
          throw new UsernameTaken(username);
        throw error;
      }
    },
    // The owner count is in the same statement as the change, so two changes at the same time
    // cannot remove the last two owners. No row: no such user, or the last owner.
    async session(id) {
      if (!UUID.test(id)) return null;
      const [row] = await sql`select * from users where id = ${id}`;
      return row
        ? { user: toUser(row), epoch: Number(row['session_epoch']) }
        : null;
    },
    async setPassword(id, passwordHash) {
      await sql`update users set password_hash = ${passwordHash},
        session_epoch = session_epoch + 1 where id = ${id}`;
    },
    async endSessions(id) {
      await sql`update users set session_epoch = session_epoch + 1 where id = ${id}`;
    },
    async setRole(id, role) {
      if (!UUID.test(id)) return null;
      const [row] = await sql`
        update users set role = ${role}
        where id = ${id}
          and (${role} = 'owner' or role <> 'owner'
            or (select count(*) from users where role = 'owner') > 1)
        returning *`;
      if (row) return toUser(row);
      if (await this.get(id)) throw new LastOwner();
      return null;
    },
    async remove(id) {
      if (!UUID.test(id)) return false;
      const rows = await sql`
        delete from users
        where id = ${id}
          and (role <> 'owner' or (select count(*) from users where role = 'owner') > 1)
        returning id`;
      if (rows.length) return true;
      if (await this.get(id)) throw new LastOwner();
      return false;
    },
  };
}

/** Starts with Joe as the owner (id `joe`), as the migration does. */
export function memoryUsers(): UsersStore {
  const users: (StudioUser & {
    passwordHash: string | null;
    epoch: number;
  })[] = [
    {
      id: FIRST_OWNER,
      username: FIRST_OWNER,
      name: 'Joe Gaudet',
      role: 'owner',
      createdAt: new Date(0).toISOString(),
      passwordHash: null,
      epoch: 0,
    },
  ];
  let next = 0;
  const plain = ({ id, username, name, role, createdAt }: StudioUser) => ({
    id,
    username,
    name,
    role,
    createdAt,
  });
  const find = (id: string) => users.find((u) => u.id === id);
  const lastOwner = (user: StudioUser) =>
    user.role === 'owner' &&
    users.filter((u) => u.role === 'owner').length === 1;
  return {
    all: () => Promise.resolve(users.map(plain)),
    get: (id) => Promise.resolve(find(id) ? plain(find(id)!) : null),
    byUsername(username) {
      const user = users.find((u) => u.username === username);
      return Promise.resolve(
        user ? { ...plain(user), passwordHash: user.passwordHash } : null,
      );
    },
    session(id) {
      const user = find(id);
      return Promise.resolve(
        user ? { user: plain(user), epoch: user.epoch } : null,
      );
    },
    setPassword(id, passwordHash) {
      const user = find(id);
      if (user) Object.assign(user, { passwordHash, epoch: user.epoch + 1 });
      return Promise.resolve();
    },
    endSessions(id) {
      const user = find(id);
      if (user) user.epoch++;
      return Promise.resolve();
    },
    add(user) {
      if (users.some((u) => u.username === user.username))
        return Promise.reject(new UsernameTaken(user.username));
      const added = {
        ...user,
        epoch: 0,
        id: `user-${++next}`,
        createdAt: new Date().toISOString(),
      };
      users.push(added);
      return Promise.resolve(plain(added));
    },
    setRole(id, role) {
      const user = find(id);
      if (user && role !== 'owner' && lastOwner(user))
        return Promise.reject(new LastOwner());
      if (user) user.role = role;
      return Promise.resolve(user ? plain(user) : null);
    },
    remove(id) {
      const i = users.findIndex((u) => u.id === id);
      if (i >= 0 && lastOwner(users[i]!))
        return Promise.reject(new LastOwner());
      if (i >= 0) users.splice(i, 1);
      return Promise.resolve(i >= 0);
    },
  };
}
