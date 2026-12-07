// The studio page of the comments: Joe approves or removes reader comments and reads the suggestions.
// The mount in app.ts puts HTTP Basic auth in front of these routes.
import { Hono, type Context } from 'hono';
import { html } from 'hono/html';
import type {
  CommunityStore,
  StudioComment,
  Suggestion,
} from './community-store';

export interface StudioOptions {
  store: CommunityStore;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATES = { approve: 'approved', remove: 'removed' } as const;

/**
 * The browser keeps the Basic auth credentials, so a form on an other site can post here.
 * Accept a change only when the Origin header is this site.
 */
function sameOrigin(c: Context) {
  const url = new URL(c.req.url);
  // Vercel ends TLS before the function, so the request URL is http. The proxy sends the real scheme.
  const proto = c.req.header('x-forwarded-proto')?.split(',')[0]?.trim();
  const expected = proto ? `${proto}://${url.host}` : url.origin;
  return c.req.header('origin') === expected;
}

const when = (iso: string) => iso.slice(0, 16).replace('T', ' ');

const post = (c: StudioComment) =>
  html`<a href="/coffee/${encodeURIComponent(c.postSlug)}/">${c.postTitle}</a>`;

const pendingItem = (c: StudioComment) =>
  html` <li>
    <article>
      <header>
        <strong>${c.name}</strong> on ${post(c)},
        <time datetime="${c.createdAt}">${when(c.createdAt)}</time>
      </header>
      <p>${c.body}</p>
      <form method="post" action="/studio/comments/${c.id}/approve">
        <button type="submit">Approve</button>
      </form>
      <form method="post" action="/studio/comments/${c.id}/remove">
        <button type="submit">Remove</button>
      </form>
    </article>
  </li>`;

const approvedItem = (c: StudioComment) =>
  html` <li><strong>${c.name}</strong> on ${post(c)}: ${c.body}</li>`;

const suggestionItem = (s: Suggestion) =>
  html` <li>
    <strong>${s.name}</strong>${s.city ? html`, ${s.city}` : ''}
    ${s.order ? html`: ${s.order}` : ''}
    <time datetime="${s.createdAt}">${when(s.createdAt)}</time>
  </li>`;

const list = <T>(items: T[], item: (value: T) => unknown, empty: string) =>
  items.length
    ? html`<ul>
        ${items.map(item)}
      </ul>`
    : html`<p>${empty}</p>`;

export function createStudio({ store }: StudioOptions) {
  const app = new Hono();

  app.get('/comments', async (c) => {
    const [pending, suggestions, approved] = await Promise.all([
      store.pendingComments(),
      store.newestSuggestions(20),
      store.newestApprovedComments(20),
    ]);
    return c.html(
      html`<!doctype html>
        <html lang="en">
          <head>
            <meta charset="utf-8" />
            <meta
              name="viewport"
              content="width=device-width, initial-scale=1"
            />
            <title>Comments · Studio</title>
            <link rel="stylesheet" href="/app.css" />
          </head>
          <body>
            <main>
              <h1>Comments</h1>
              <section>
                <h2>Pending (${pending.length})</h2>
                ${list(pending, pendingItem, 'No comment waits for review.')}
              </section>
              <section>
                <h2>Newest suggestions</h2>
                ${list(suggestions, suggestionItem, 'No suggestions yet.')}
              </section>
              <section>
                <h2>Newest approved comments</h2>
                ${list(approved, approvedItem, 'No approved comments yet.')}
              </section>
            </main>
          </body>
        </html>`,
    );
  });

  app.post('/comments/:id/:action{approve|remove}', async (c) => {
    if (!sameOrigin(c))
      return c.text('Forbidden: the origin is not this site.', 403);
    const id = c.req.param('id');
    const action = c.req.param('action') as keyof typeof STATES;
    if (!UUID.test(id) || !(await store.setCommentState(id, STATES[action])))
      return c.text('No such comment.', 404);
    return c.redirect('/studio/comments', 303);
  });

  return app;
}
