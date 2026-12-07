import { describe, expect, it } from 'vitest';
import { memoryStore } from './community-store';
import { createStudio } from './studio';

const origin = 'http://localhost';

async function setup() {
  const store = memoryStore({
    posts: [
      {
        id: 'p1',
        slug: 'le-k',
        title: 'Le <b>K</b> & "Co"',
        status: 'published',
      },
    ],
  });
  const pending = await store.addComment({
    postId: 'p1',
    name: '<script>alert(1)</script>',
    body: 'Hi "there" & <i>you</i>',
  });
  const approved = await store.addComment({
    postId: 'p1',
    name: 'Bo',
    body: 'Old and good',
  });
  await store.setCommentState(approved.id, 'approved');
  await store.addSuggestion({
    name: 'Kafé <x>',
    city: 'Oslo',
    order: 'cortado',
    ipHash: 'h',
  });
  const app = createStudio({ store });
  const act = (id: string, action: string, headers: Record<string, string>) =>
    app.request(`/comments/${id}/${action}`, { method: 'POST', headers });
  return { store, app, pending, approved, act };
}

describe('GET /comments', () => {
  it('renders the pending, suggestion and approved lists, escaped', async () => {
    const { app, pending } = await setup();
    const res = await app.request('/comments');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    const html = await res.text();
    expect(html).toContain('href="/app.css"');
    expect(html).not.toContain('<script');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('Le &lt;b&gt;K&lt;/b&gt; &amp; &quot;Co&quot;');
    expect(html).toContain('href="/coffee/le-k/"');
    expect(html).toContain('Kafé &lt;x&gt;');
    expect(html).toContain('Old and good');
    expect(html).toContain(`action="/studio/comments/${pending.id}/approve"`);
    expect(html).toContain(`action="/studio/comments/${pending.id}/remove"`);
  });
});

describe('POST /comments/:id/:action', () => {
  it('answers 403 when the Origin header is missing', async () => {
    const { act, pending, store } = await setup();
    expect((await act(pending.id, 'approve', {})).status).toBe(403);
    expect(store.comments[0]?.state).toBe('pending');
  });

  it('answers 403 to a cross-site Origin', async () => {
    const { act, pending, store } = await setup();
    const res = await act(pending.id, 'remove', { origin: 'https://evil.io' });
    expect(res.status).toBe(403);
    expect(store.comments[0]?.state).toBe('pending');
  });

  it('approves on the same origin and redirects with 303', async () => {
    const { act, pending, store } = await setup();
    const res = await act(pending.id, 'approve', { origin });
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/studio/comments');
    expect(store.comments[0]?.state).toBe('approved');
  });

  it('removes on the same origin and redirects with 303', async () => {
    const { act, pending, store } = await setup();
    const res = await act(pending.id, 'remove', { origin });
    expect(res.status).toBe(303);
    expect(store.comments[0]?.state).toBe('removed');
  });

  it('accepts the https origin when a proxy ends TLS', async () => {
    const { act, pending } = await setup();
    const res = await act(pending.id, 'approve', {
      origin: 'https://localhost',
      'x-forwarded-proto': 'https',
    });
    expect(res.status).toBe(303);
  });

  it('answers 404 for an unknown id', async () => {
    const { act } = await setup();
    const unknown = '00000000-0000-4000-8000-000000000000';
    expect((await act(unknown, 'approve', { origin })).status).toBe(404);
    expect((await act('not-a-uuid', 'approve', { origin })).status).toBe(404);
  });

  it('answers 404 for an unknown action', async () => {
    const { act, pending } = await setup();
    expect((await act(pending.id, 'delete', { origin })).status).toBe(404);
  });
});
