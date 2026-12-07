import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render, click, fillIn, waitFor } from '@ember/test-helpers';
import StopComments from 'worldcoffeetour/components/stop-comments';

const stop = { slug: 'wip-coffee', title: 'WIP Coffee' };

module('Integration | Component | stop-comments', function (hooks) {
  setupRenderingTest(hooks);
  let calls: { url: string; init?: RequestInit }[] = [];
  const realFetch = window.fetch.bind(window);
  hooks.beforeEach(function () {
    calls = [];
    sessionStorage.clear();
    const json = { 'content-type': 'application/json' };
    window.fetch = ((url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (init?.method === 'POST') {
        const sent = JSON.parse(init.body as string) as {
          name: string;
          body: string;
        };
        const comment = {
          id: 'n1',
          name: sent.name,
          body: sent.body,
          createdAt: new Date().toISOString(),
          state: 'pending',
        };
        return Promise.resolve(
          new Response(JSON.stringify({ comment }), {
            status: 201,
            headers: json,
          }),
        );
      }
      const comments = [
        {
          id: 'c1',
          name: 'Tina',
          body: 'So good.',
          createdAt: '2026-01-01T00:00:00Z',
        },
      ];
      return Promise.resolve(
        new Response(JSON.stringify({ comments }), {
          status: 200,
          headers: json,
        }),
      );
    }) as typeof fetch;
  });
  hooks.afterEach(() => {
    window.fetch = realFetch;
  });

  test('it loads the approved comments of the stop', async function (assert) {
    await render(<template><StopComments @stop={{stop}} /></template>);
    await waitFor('.comment');
    assert.strictEqual(calls[0]!.url, '/api/comments/wip-coffee');
    assert.dom('.comment').exists({ count: 1 });
    assert.dom('.comments-count').hasText('1');
  });

  test('it shows the errors next to the fields and focuses the first', async function (assert) {
    await render(<template><StopComments @stop={{stop}} /></template>);
    await click('.composer-send');
    assert.dom('#err-name').isVisible();
    assert.dom('#err-body').isVisible();
    assert.dom('input[name="name"]').isFocused().hasAttribute('aria-invalid');
  });

  test('it posts a comment and shows it as waiting for Joe', async function (assert) {
    await render(<template><StopComments @stop={{stop}} /></template>);
    await fillIn('input[name="name"]', 'Sam');
    await fillIn('textarea[name="body"]', 'Great view.');
    await click('.composer-send');
    const post = calls.find((c) => c.init?.method === 'POST')!;
    assert.strictEqual(post.url, '/api/comments/wip-coffee');
    assert.deepEqual(JSON.parse(post.init!.body as string), {
      name: 'Sam',
      body: 'Great view.',
      website: '',
    });
    assert.dom('.comment.is-pending').containsText('Great view.');
    assert.dom('.comment.is-pending .pending-pill').hasText('Waiting for Joe');
    assert.dom('textarea[name="body"]').hasValue('');
  });

  test('it keeps a honeypot field off screen and out of the tab order', async function (assert) {
    await render(<template><StopComments @stop={{stop}} /></template>);
    assert
      .dom('input[name="website"]')
      .hasAttribute('tabindex', '-1')
      .hasAttribute('autocomplete', 'off');
  });
});
