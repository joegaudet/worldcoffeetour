// Each studio route for each kind of caller: the owner, an editor on a post of its own, an editor
// on a post of another user, a moderator, and the bearer token. `deny` is 403. `allow` is any
// answer of the handler (not 401 or 403): the body of a request here is not always valid.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Render } from '@veneer-ts/ssr';
import { createServer } from './app';
import { memoryStore } from './community-store';
import { memoryPosts } from './posts-store';
import { hashPassword, memoryUsers } from './users-store';

const env = {
  STUDIO_PASSWORD: 'pw-for-tests',
  STUDIO_API_TOKEN: 'token-for-tests',
  IP_HASH_SALT: 'salt-for-tests',
  STUDIO_SESSION_SECRET: 'session-secret-for-tests',
};
const ORIGIN = 'http://localhost';
const PASSWORD = 'a password of the team';

type Actor = 'owner' | 'editorOwn' | 'editorOther' | 'moderator' | 'token';
type Expect = 'allow' | 'deny';
/** A route, and what each actor gets. `:id` is the post of the actor. */
type Row = [method: string, path: string, outcome: Record<Actor, Expect>];

const all = (e: Expect): Record<Actor, Expect> => ({
  owner: e,
  editorOwn: e,
  editorOther: e,
  moderator: e,
  token: e,
});
const OWNER_ONLY = { ...all('deny'), owner: 'allow' } as const;
/** Posts, cafes and the sync: the owner, the editors and the token. */
const CONTENT = { ...all('allow'), moderator: 'deny' } as const;
/** A change of one post: the rule editor-own-post. */
const POST_WRITE = { ...CONTENT, editorOther: 'deny' } as const;
const COMMENTS = {
  ...all('deny'),
  owner: 'allow',
  moderator: 'allow',
} as const;
/** The pages and routes of a signed-in user (not the token). */
const USERS_ONLY = { ...all('allow'), token: 'deny' } as const;

const ROWS: Row[] = [
  ['GET', '/studio/api/cafes', CONTENT],
  ['GET', '/studio/api/cafes/cafe-1', CONTENT],
  ['POST', '/studio/api/cafes', CONTENT],
  ['PUT', '/studio/api/cafes/cafe-1', CONTENT],
  ['GET', '/studio/api/posts', CONTENT],
  ['GET', '/studio/api/posts/:id', CONTENT],
  ['POST', '/studio/api/posts', CONTENT],
  ['PATCH', '/studio/api/posts/:id', POST_WRITE],
  ['POST', '/studio/api/posts/:id/status', POST_WRITE],
  ['PUT', '/studio/api/posts/:id/cafe', POST_WRITE],
  ['POST', '/studio/api/posts/:id/photos/token', POST_WRITE],
  ['POST', '/studio/api/posts/:id/photos', POST_WRITE],
  ['PATCH', '/studio/api/posts/:id/photos', POST_WRITE],
  ['PATCH', '/studio/api/posts/:id/photos/x', POST_WRITE],
  ['DELETE', '/studio/api/posts/:id/photos/x', POST_WRITE],
  ['POST', '/studio/api/posts/:id/narrations', POST_WRITE],
  ['POST', '/studio/api/posts/:id/narrations/x/transcribe', POST_WRITE],
  ['PATCH', '/studio/api/posts/:id/narrations/x', POST_WRITE],
  ['POST', '/studio/api/posts/:id/polish', POST_WRITE],
  ['POST', '/studio/api/posts/:id/publish', POST_WRITE],
  ['PUT', '/studio/api/posts/:id/schedule', POST_WRITE],
  ['GET', '/studio/api/calendar?from=2026-01-01&to=2026-01-31', CONTENT],
  ['POST', '/studio/api/instagram/sync', CONTENT],
  ['GET', '/studio/api/comments', COMMENTS],
  ['GET', '/studio/api/comments/count', COMMENTS],
  ['PATCH', '/studio/api/comments/x', COMMENTS],
  ['GET', '/studio/api/users', OWNER_ONLY],
  ['POST', '/studio/api/users', OWNER_ONLY],
  ['PATCH', '/studio/api/users/victim', OWNER_ONLY],
  ['DELETE', '/studio/api/users/victim', OWNER_ONLY],
  ['GET', '/studio/passkeys', USERS_ONLY],
  ['POST', '/studio/api/me/password', USERS_ONLY],
];

async function setup() {
  const users = memoryUsers();
  const hash = await hashPassword(PASSWORD);
  for (const [username, role] of [
    ['ana', 'editor'],
    ['bo', 'moderator'],
    ['victim', 'moderator'],
  ] as const)
    await users.add({ username, name: null, role, passwordHash: hash });
  const posts = memoryPosts([]);
  const app = createServer({
    render: vi.fn<Render>(),
    env,
    repo: { loadTour: () => Promise.resolve([]) },
    store: memoryStore(),
    posts,
    users,
  });
  const signIn = async (username: string, password = PASSWORD) => {
    const res = await app.request('/studio/login', {
      method: 'POST',
      body: new URLSearchParams({ username, password }),
      headers: {
        origin: ORIGIN,
        'content-type': 'application/x-www-form-urlencoded',
      },
    });
    return { cookie: (res.headers.get('set-cookie') ?? '').split(';')[0]! };
  };
  const joe = await signIn('joe', env.STUDIO_PASSWORD);
  const ana = await signIn('ana');
  const bo = await signIn('bo');
  const draft = async (headers: Record<string, string>, slug: string) => {
    const res = await app.request('/studio/api/posts', {
      method: 'POST',
      headers: {
        ...headers,
        origin: ORIGIN,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ title: 'Kafé', slug, visited_on: '2026-01-02' }),
    });
    return ((await res.json()) as { post: { id: string } }).post.id;
  };
  const joesPost = await draft(joe, 'joes');
  const anasPost = await draft(ana, 'anas');
  const victim = (await users.byUsername('victim'))!.id;
  const callers: Record<
    Actor,
    { headers: Record<string, string>; post: string }
  > = {
    owner: { headers: joe, post: joesPost },
    editorOwn: { headers: ana, post: anasPost },
    editorOther: { headers: ana, post: joesPost },
    moderator: { headers: bo, post: anasPost },
    token: {
      headers: { authorization: `Bearer ${env.STUDIO_API_TOKEN}` },
      post: joesPost,
    },
  };
  return { app, callers, victim };
}

describe('the roles on each studio route', () => {
  let world: Awaited<ReturnType<typeof setup>>;
  // One world for all rows: a row that changes data does not change what the next row checks.
  beforeAll(async () => {
    world = await setup();
  });

  const cases = ROWS.flatMap(([method, path, outcome]) =>
    (Object.keys(outcome) as Actor[]).map(
      (actor) => [actor, method, path, outcome[actor]] as const,
    ),
  );

  it.each(cases)('%s: %s %s is %s', async (actor, method, path, expected) => {
    const { headers, post } = world.callers[actor];
    const url = path
      .replace(':id', post)
      .replace('/users/victim', `/users/${world.victim}`);
    const res = await world.app.request(url, {
      method,
      headers: {
        ...headers,
        origin: ORIGIN,
        'content-type': 'application/json',
      },
      ...(method === 'GET' ? {} : { body: '{}' }),
    });
    if (expected === 'deny') expect(res.status).toBe(403);
    else expect([401, 403]).not.toContain(res.status);
  });
});

// A delete removes the post that the next actor checks, so each actor has its own world.
describe('the roles on DELETE /studio/api/posts/:id', () => {
  const outcome: Record<Actor, Expect> = POST_WRITE;
  it.each(Object.entries(outcome))('%s is %s', async (actor, expected) => {
    const world = await setup();
    const { headers, post } = world.callers[actor as Actor];
    const res = await world.app.request(`/studio/api/posts/${post}`, {
      method: 'DELETE',
      headers: { ...headers, origin: ORIGIN },
    });
    if (expected === 'deny') expect(res.status).toBe(403);
    else expect(res.status).toBe(200);
  });
});
