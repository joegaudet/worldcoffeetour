// The users of the studio and their roles, on Neon or in memory (db/migrations/005_users.sql).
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
  /** Null when no user has the id. */
  setRole(id: string, role: Role): Promise<StudioUser | null>;
  /** Removes the user and the passkeys of the user. False when no user has the id. */
  remove(id: string): Promise<boolean>;
}

/** The first owner. He signs in with STUDIO_PASSWORD while he has no password hash. */
export const FIRST_OWNER = 'joe';

export class UsernameTaken extends Error {
  constructor(username: string) {
    super(`The user name "${username}" is taken.`);
  }
}

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  length: number,
) => Promise<Buffer>;

/** `scrypt$<salt>$<hash>`, base64url. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 32);
  return `scrypt$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

export async function checkPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const [kind, salt, hash] = stored.split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64url');
  const actual = await scryptAsync(
    password,
    Buffer.from(salt, 'base64url'),
    expected.length,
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
    async setRole(id, role) {
      if (!UUID.test(id)) return null;
      const [row] =
        await sql`update users set role = ${role} where id = ${id} returning *`;
      return row ? toUser(row) : null;
    },
    async remove(id) {
      if (!UUID.test(id)) return false;
      return (
        (await sql`delete from users where id = ${id} returning id`).length > 0
      );
    },
  };
}

/** Starts with Joe as the owner (id `joe`), as the migration does. */
export function memoryUsers(): UsersStore {
  const users: (StudioUser & { passwordHash: string | null })[] = [
    {
      id: FIRST_OWNER,
      username: FIRST_OWNER,
      name: 'Joe Gaudet',
      role: 'owner',
      createdAt: new Date(0).toISOString(),
      passwordHash: null,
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
  return {
    all: () => Promise.resolve(users.map(plain)),
    get: (id) => Promise.resolve(find(id) ? plain(find(id)!) : null),
    byUsername: (username) =>
      Promise.resolve(
        structuredClone(users.find((u) => u.username === username) ?? null),
      ),
    add(user) {
      if (users.some((u) => u.username === user.username))
        return Promise.reject(new UsernameTaken(user.username));
      const added = {
        ...user,
        id: `user-${++next}`,
        createdAt: new Date().toISOString(),
      };
      users.push(added);
      return Promise.resolve(plain(added));
    },
    setRole(id, role) {
      const user = find(id);
      if (user) user.role = role;
      return Promise.resolve(user ? plain(user) : null);
    },
    remove(id) {
      const i = users.findIndex((u) => u.id === id);
      if (i >= 0) users.splice(i, 1);
      return Promise.resolve(i >= 0);
    },
  };
}
