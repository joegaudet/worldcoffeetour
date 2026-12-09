import { describe, expect, it } from 'vitest';
import {
  checkPassword,
  hashPassword,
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

  it('refuses a hash that is not of this format', async () => {
    expect(await checkPassword('x', 'plain-text')).toBe(false);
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
});
