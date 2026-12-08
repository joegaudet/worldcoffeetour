import { module, test } from 'qunit';
import type ApplicationInstance from '@ember/application/instance';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import CommentsPage from '../../../studio/comments-page';
import type { StudioComments } from '../../../studio/types';
import { StudioCommentsHarness } from 'worldcoffeetour/tests/harnesses/studio-comments.harness';

const DATA: StudioComments = {
  pending: [
    {
      id: 'c1',
      name: 'Ana',
      body: 'Great cortado',
      createdAt: '2026-12-08T10:00:00Z',
      postSlug: 'le-k',
      postTitle: 'Le K',
    },
  ],
  approved: [
    {
      id: 'c2',
      name: 'Bo',
      body: 'Old and good',
      createdAt: '2026-12-01T10:00:00Z',
      postSlug: 'le-k',
      postTitle: 'Le K',
    },
  ],
  suggestions: [
    {
      id: 's1',
      name: 'Kafé',
      city: 'Oslo',
      order: 'cortado',
      createdAt: '2026-12-02T10:00:00Z',
    },
  ],
};

module('Integration | Studio | comments page', function (hooks) {
  setupRenderingTest(hooks);

  hooks.beforeEach(function () {
    (this.owner as ApplicationInstance).setupRouter();
  });

  test('it shows the pending comments first, with their stop, and a tab for each list', async function (assert) {
    const noop = () => Promise.resolve(true);
    await render(
      <template><CommentsPage @data={{DATA}} @onSetState={{noop}} /></template>,
    );
    const page = new StudioCommentsHarness(ember());
    assert.deepEqual(await page.tabs(), [
      'Pending 1',
      'Approved 1',
      'Suggestions 1',
    ]);
    assert.deepEqual(await page.items(), [
      'Ana on Le K Great cortado 2026-12-08 Approve Remove',
    ]);
    await page.openTab(/Suggestions/);
    assert.deepEqual(await page.items(), ['Kafé Oslo · cortado 2026-12-02']);
  });

  test('approve and remove call the server, and say what happened', async function (assert) {
    const calls: string[] = [];
    const set = (id: string, state: string) => {
      calls.push(`${id} ${state}`);
      return Promise.resolve(true);
    };
    await render(
      <template><CommentsPage @data={{DATA}} @onSetState={{set}} /></template>,
    );
    const page = new StudioCommentsHarness(ember());
    await page.act('Approve', 'Ana');
    assert.strictEqual(await page.status(), 'The comment of Ana is approved.');
    await page.openTab(/Approved/);
    await page.act('Remove', 'Bo');
    assert.deepEqual(calls, ['c1 approved', 'c2 removed']);
    assert.strictEqual(await page.status(), 'The comment of Bo is removed.');
  });

  test('an empty list says so', async function (assert) {
    const empty: StudioComments = {
      pending: [],
      approved: [],
      suggestions: [],
    };
    const noop = () => Promise.resolve(true);
    await render(
      <template>
        <CommentsPage @data={{empty}} @onSetState={{noop}} />
      </template>,
    );
    const page = new StudioCommentsHarness(ember());
    assert.strictEqual(
      await page.empty(),
      'No comment waits for review. New comments from readers show here.',
    );
  });
});
