import { describe, expect, it } from 'vitest';
import type { Principal } from '@benchdog-ts/authz';
import { postResource, studioAuthz, type Role } from './studio-policy';

const user = (id: string, role: Role): Principal => ({
  id,
  kind: 'user',
  roles: [role],
  attributes: {},
});
const owner = user('u-owner', 'owner');
const editor = user('u-editor', 'editor');
const moderator = user('u-moderator', 'moderator');

const kind = (k: string) => ({ kind: k, attributes: {} });
const post = (
  status: 'draft' | 'published',
  created_by: string | null,
  source: 'studio' | 'sync' | 'skill' = 'sync',
) => postResource({ id: 'p1', status, created_by, source });

describe('the studio policy', () => {
  const authz = studioAuthz();
  const can = async (p: Principal, action: string, r = kind('post')) =>
    (await authz.can(p, action, r)).allow;

  it.each([
    ['owner', owner, 'read', 'user', true],
    ['owner', owner, 'update', 'comment', true],
    ['editor', editor, 'create', 'post', true],
    ['editor', editor, 'read', 'post', true],
    ['editor', editor, 'update', 'cafe', true],
    ['editor', editor, 'sync', 'instagram', true],
    ['editor', editor, 'update', 'comment', false],
    ['editor', editor, 'read', 'user', false],
    ['moderator', moderator, 'read', 'comment', true],
    ['moderator', moderator, 'update', 'comment', true],
    ['moderator', moderator, 'read', 'post', false],
    ['moderator', moderator, 'update', 'cafe', false],
    ['moderator', moderator, 'sync', 'instagram', false],
  ] as const)('%s: %s %s is %s', async (_, p, action, k, allow) => {
    expect(await can(p, action, kind(k))).toBe(allow);
  });

  it('lets the owner change any post', async () => {
    expect(await can(owner, 'update', post('published', 'u-editor'))).toBe(
      true,
    );
  });

  it('lets an editor change a post that the editor made, in any status', async () => {
    expect(await can(editor, 'update', post('published', 'u-editor'))).toBe(
      true,
    );
    expect(await can(editor, 'publish', post('draft', 'u-editor'))).toBe(true);
  });

  it('lets an editor change a draft that has no author (from the review skill or Instagram)', async () => {
    expect(await can(editor, 'update', post('draft', null, 'sync'))).toBe(true);
    expect(await can(editor, 'update', post('draft', null, 'skill'))).toBe(
      true,
    );
  });

  it('stops an editor on a studio draft with no author (its author was removed)', async () => {
    expect(await can(editor, 'update', post('draft', null, 'studio'))).toBe(
      false,
    );
  });

  it('gives the service role of the bearer token all posts and no users', async () => {
    const token: Principal = {
      id: 't',
      kind: 'service',
      roles: ['service'],
      attributes: {},
    };
    expect(await can(token, 'update', post('published', 'u-owner'))).toBe(true);
    expect(await can(token, 'read', kind('user'))).toBe(false);
    expect(await can(token, 'update', kind('comment'))).toBe(false);
  });

  it('stops an editor on the post of another person, and on a published post with no author', async () => {
    expect(await can(editor, 'update', post('draft', 'u-owner'))).toBe(false);
    expect(await can(editor, 'update', post('published', null))).toBe(false);
  });

  it('stops a moderator on all posts', async () => {
    expect(await can(moderator, 'update', post('draft', null))).toBe(false);
  });
});
