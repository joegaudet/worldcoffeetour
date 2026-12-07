import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render, waitFor } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import { StopCommentsHarness } from 'worldcoffeetour/tests/harnesses/stop-comments.harness';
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
    const comments = new StopCommentsHarness(ember());
    assert.strictEqual(calls[0]!.url, '/api/comments/wip-coffee');
    await comments.comments.should.deep.equal(['So good.']);
    await comments.badge.should.equal('1');
  });

  test('it shows the errors next to the fields and focuses the first', async function (assert) {
    await render(<template><StopComments @stop={{stop}} /></template>);
    const comments = new StopCommentsHarness(ember());
    await comments.post();
    await comments.errors.should.deep.equal({
      name: 'Add your name, so Joe knows who wrote it.',
      body: 'Write a comment first.',
    });
    await comments.invalidFields.should.deep.equal(['name', 'body']);
    assert.strictEqual(document.activeElement?.getAttribute('name'), 'name');
  });

  test('it posts a comment and shows it as waiting for Joe', async function (assert) {
    await render(<template><StopComments @stop={{stop}} /></template>);
    const comments = new StopCommentsHarness(ember());
    await comments.write('Sam', 'Great view.');
    await comments.post();
    const post = calls.find((c) => c.init?.method === 'POST')!;
    assert.strictEqual(post.url, '/api/comments/wip-coffee');
    assert.deepEqual(JSON.parse(post.init!.body as string), {
      name: 'Sam',
      body: 'Great view.',
      website: '',
    });
    await comments.waiting.should.deep.equal(['Great view.']);
    await comments.draft.should.equal('');
  });

  test('it keeps a honeypot field off screen and out of the tab order', async function () {
    await render(<template><StopComments @stop={{stop}} /></template>);
    const comments = new StopCommentsHarness(ember());
    await comments.honeypot.should.deep.equal({
      tabindex: '-1',
      autocomplete: 'off',
    });
  });
});
