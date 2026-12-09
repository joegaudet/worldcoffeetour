import { describe, expect, it } from 'vitest';
import {
  checkPassword,
  DUMMY_HASH,
  hashPassword,
  LastOwner,
  memoryUsers,
  UsernameTaken,
} from './users-store';

describe('passwords', () => {
  it('checks a password against its hash, and the hash has a salt', async () => {
    const hash = await hashPassword('a long password');
    expect(hash).not.toContain('a long password');
    expect(await checkPassword('a long password', hash)).toBe(true);
    expect(await checkPassword('another password', hash)).toBe(false);
    expect(await hashPassword('a long password')).not.toBe(hash);
  });

  it('keeps the scrypt cost in the hash: N 2^17, r 8, p 1', async () => {
    const hash = await hashPassword('a long password');
    expect(hash).toMatch(/^scrypt\$131072\$8\$1\$[\w-]+\$[\w-]+$/);
  });

  it('refuses a hash that is not of this format, also the old short format', async () => {
    expect(await checkPassword('x', 'plain-text')).toBe(false);
    expect(await checkPassword('x', 'scrypt$c2FsdA$aGFzaA')).toBe(false);
  });

  it('has a dummy hash of the same cost, which no password matches in practice', async () => {
    expect(DUMMY_HASH).toMatch(/^scrypt\$131072\$8\$1\$/);
    expect(await checkPassword('', DUMMY_HASH)).toBe(false);
  });
});

describe('the users in memory', () => {
  it('starts with Joe as the owner, and adds users with a lower-case name', async () => {
    const users = memoryUsers();
    expect((await users.all()).map((u) => [u.username, u.role])).toEqual([
      ['joe', 'owner'],
    ]);
    const ana = await users.add({
      username: 'ana',
      name: 'Ana',
      role: 'editor',
      passwordHash: 'h',
    });
    expect(await users.get(ana.id)).toMatchObject({
      username: 'ana',
      role: 'editor',
    });
    expect((await users.byUsername('ana'))?.passwordHash).toBe('h');
    await expect(
      users.add({
        username: 'ana',
        name: null,
        role: 'moderator',
        passwordHash: 'h',
      }),
    ).rejects.toBeInstanceOf(UsernameTaken);
  });

  it('changes a role and removes a user', async () => {
    const users = memoryUsers();
    const bo = await users.add({
      username: 'bo',
      name: null,
      role: 'moderator',
      passwordHash: 'h',
    });
    expect((await users.setRole(bo.id, 'editor'))?.role).toBe('editor');
    expect(await users.setRole('nobody', 'editor')).toBeNull();
    expect(await users.remove(bo.id)).toBe(true);
    expect(await users.get(bo.id)).toBeNull();
    expect(await users.remove(bo.id)).toBe(false);
  });

  it('refuses to demote or remove the last owner, in the same step as the change', async () => {
    const users = memoryUsers();
    await expect(users.setRole('joe', 'editor')).rejects.toBeInstanceOf(
      LastOwner,
    );
    await expect(users.remove('joe')).rejects.toBeInstanceOf(LastOwner);
    const al = await users.add({
      username: 'al',
      name: null,
      role: 'owner',
      passwordHash: 'h',
    });
    expect((await users.setRole('joe', 'editor'))?.role).toBe('editor');
    await expect(users.remove(al.id)).rejects.toBeInstanceOf(LastOwner);
  });
});
