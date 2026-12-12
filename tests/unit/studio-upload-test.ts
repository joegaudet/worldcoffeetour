import { module, test } from 'qunit';
import { setupTest } from 'worldcoffeetour/tests/helpers';
import type Store from 'worldcoffeetour/services/store';
import { uploadFile } from '../../studio/upload';

type Call = { url: string; init?: RequestInit };

module('Unit | Studio | upload', function (hooks) {
  setupTest(hooks);
  let store: Store;
  const realFetch = window.fetch.bind(window);
  let calls: Call[] = [];
  /** The answers of the fake network, by URL. */
  let answer: (url: string) => Response;
  hooks.beforeEach(function () {
    store = this.owner.lookup('service:store') as Store;
    calls = [];
    window.fetch = (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      calls.push({ url, ...(init ? { init } : {}) });
      return Promise.resolve(answer(url));
    };
  });
  hooks.afterEach(function () {
    window.fetch = realFetch;
  });

  test('a file goes to the bucket with the signed form, and gives its URL on the site', async function (assert) {
    answer = (url) =>
      url.endsWith('/photos/upload')
        ? Response.json({
            url: 'https://bucket.example/',
            fields: { key: 'posts/p1/cup-ab.jpg', Policy: 'p' },
            file: 'https://worldcoffeetour.com/photos/posts/p1/cup-ab.jpg',
          })
        : new Response(null, { status: 204 });
    const file = new File(['jpeg'], 'Cup 1.JPG', { type: 'image/jpeg' });

    const url = await uploadFile(store, 'p1', file, file.name, 'photo');

    assert.strictEqual(
      url,
      'https://worldcoffeetour.com/photos/posts/p1/cup-ab.jpg',
    );
    assert.deepEqual(
      calls.map((c) => c.url),
      ['/studio/api/posts/p1/photos/upload', 'https://bucket.example/'],
    );
    assert.deepEqual(JSON.parse(calls[0]!.init!.body as string), {
      pathname: 'posts/p1/cup-1.jpg',
      kind: 'photo',
      type: 'image/jpeg',
    });
    const sent = calls[1]!.init!;
    const form = sent.body as FormData;
    assert.deepEqual([...form.keys()], ['key', 'Policy', 'file']);
    // The browser sets the multipart type with its boundary, and the bucket gets no cookie.
    assert.false(new Headers(sent.headers).has('content-type'));
    assert.notStrictEqual(sent.credentials, 'include');
  });

  test('the Railway bucket answers 200 with no body: the file is in, so the upload passes', async function (assert) {
    answer = (url) =>
      url.endsWith('/photos/upload')
        ? Response.json({
            url: 'https://bucket.example/',
            fields: { key: 'k' },
            file: 'https://worldcoffeetour.com/photos/k',
          })
        : new Response('', { status: 200 });
    const file = new File(['x'], 'cup.jpg', { type: 'image/jpeg' });

    assert.strictEqual(
      await uploadFile(store, 'p1', file, file.name, 'photo'),
      'https://worldcoffeetour.com/photos/k',
    );
  });

  test('the bucket says "slow down" (503): the upload tries again, and the file goes in', async function (assert) {
    let posts = 0;
    answer = (url) =>
      url.endsWith('/photos/upload')
        ? Response.json({
            url: 'https://bucket.example/',
            fields: { key: 'k' },
            file: 'https://worldcoffeetour.com/photos/k',
          })
        : new Response(null, { status: ++posts === 1 ? 503 : 204 });
    const file = new File(['x'], 'cup.jpg', { type: 'image/jpeg' });

    const url = await uploadFile(store, 'p1', file, file.name, 'photo');

    assert.strictEqual(url, 'https://worldcoffeetour.com/photos/k');
    assert.strictEqual(posts, 2);
  });

  test('a bucket that refuses the file for a different cause gets one try, and the error has the status', async function (assert) {
    let posts = 0;
    answer = (url) =>
      url.endsWith('/photos/upload')
        ? Response.json({
            url: 'https://bucket.example/',
            fields: {},
            file: 'f',
          })
        : new Response(null, { status: (++posts, 403) });
    const file = new File(['x'], 'cup.jpg', { type: 'image/jpeg' });
    await assert.rejects(
      uploadFile(store, 'p1', file, file.name, 'photo'),
      /The bucket refused the file \(403\)\./,
    );
    assert.strictEqual(posts, 1);
  });

  test('a refused upload gives the error of the server', async function (assert) {
    answer = () => Response.json({ error: 'Too big.' }, { status: 400 });
    const file = new File(['x'], 'cup.jpg', { type: 'image/jpeg' });
    await assert.rejects(
      uploadFile(store, 'p1', file, file.name, 'photo'),
      /Too big\./,
    );
  });

  test('with a Blob store, the upload goes to the Blob client', async function (assert) {
    answer = () => Response.json({ error: 'Blob' }, { status: 409 });
    const file = new File(['x'], 'cup.jpg', { type: 'image/jpeg' });
    // The Blob client keeps its own fetch, so its error shows that the upload went to it.
    await assert.rejects(
      uploadFile(store, 'p1', file, file.name, 'photo'),
      /Vercel Blob/,
    );
    assert.deepEqual(
      calls.map((c) => c.url),
      ['/studio/api/posts/p1/photos/upload'],
    );
  });
});
