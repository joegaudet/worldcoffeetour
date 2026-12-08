// The JSON API of the studio app. The mount in app.ts puts the studio sign-in in front of it.
import { Hono } from 'hono';
import {
  needsOf,
  POST_STATUSES,
  type PostStatus,
  type PostsStore,
} from './posts-store';

const isStatus = (s: string): s is PostStatus =>
  (POST_STATUSES as readonly string[]).includes(s);

export function createStudioApi({ posts }: { posts: PostsStore }) {
  const app = new Hono();

  app.get('/posts', async (c) => {
    const status = c.req.query('status');
    if (status && !isStatus(status))
      return c.json({ error: 'No such status.' }, 400);
    const list = await posts.list({
      status: status && isStatus(status) ? status : undefined,
      q: c.req.query('q'),
    });
    return c.json({
      ...list,
      posts: list.posts.map((p) => ({ ...p, needs: needsOf(p) })),
    });
  });

  return app;
}
