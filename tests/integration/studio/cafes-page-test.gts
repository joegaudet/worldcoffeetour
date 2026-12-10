import { module, test } from 'qunit';
import type ApplicationInstance from '@ember/application/instance';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import CafesPage from '../../../studio/cafes-page';
import type { CafeSummary } from '../../../server/posts-store';
import { StudioCafesHarness } from 'worldcoffeetour/tests/harnesses/studio-cafes.harness';

const CAFES: CafeSummary[] = [
  {
    id: 'a',
    name: 'WIP Coffee',
    city: 'Valparaíso',
    country: 'Chile',
    pinned: true,
  },
  { id: 'b', name: 'Pilot', city: 'Toronto', country: 'Canada', pinned: true },
  {
    id: 'c',
    name: 'Cup of joe at analog',
    city: null,
    country: null,
    pinned: false,
  },
];

module('Integration | Studio | cafes page', function (hooks) {
  setupRenderingTest(hooks);

  hooks.beforeEach(function () {
    (this.owner as ApplicationInstance).setupRouter();
  });

  test('it lists the cafes with their place and whether they are on the globe', async function () {
    await render(<template><CafesPage @cafes={{CAFES}} /></template>);
    const page = new StudioCafesHarness(ember());
    const grid = page.grid();
    await grid.rowCount.should.equal(3);
    await grid.cell(0, 'Name').text.should.equal('WIP Coffee');
    await grid.cell(0, 'Place').text.should.equal('Valparaíso, Chile');
    await grid.cell(0, 'Globe').text.should.equal('On the globe');
    await grid.cell(2, 'Place').text.should.equal('No place yet');
    await grid.cell(2, 'Globe').text.should.equal('No pin');
  });

  test('the filter and the search narrow the list', async function (assert) {
    await render(<template><CafesPage @cafes={{CAFES}} /></template>);
    const page = new StudioCafesHarness(ember());
    assert.deepEqual(await page.filters(), [
      'All 3',
      'On the globe 2',
      'No pin 1',
    ]);
    await page.pickFilter(/^No pin/);
    await page.grid().rowCount.should.equal(1);
    await page.pickFilter(/^All/);
    await page.search('toronto');
    await page.grid().rowCount.should.equal(1);
    await page.grid().cell(0, 'Name').text.should.equal('Pilot');
  });

  test('on a phone the cafes are in groups: first the cafes to fix, then one group for each place', async function (assert) {
    await render(
      <template><CafesPage @cafes={{CAFES}} @layout="groups" /></template>,
    );
    const page = new StudioCafesHarness(ember());
    assert.deepEqual(await page.groupHeads(), [
      'To fix 1',
      'Toronto, Canada 1',
      'Valparaíso, Chile 1',
    ]);
    assert.deepEqual(await page.rowsOf('To fix'), ['Cup of joe at analog']);
    assert.deepEqual(await page.rowsOf('Toronto, Canada'), ['Pilot']);
    const link = await page.linkOf('Pilot');
    assert.true(link!.endsWith('/studio/cafes/b'), link ?? '');
  });

  test('"To fix" shows 5 cafes, and "Show all" shows the others', async function (assert) {
    const many: CafeSummary[] = Array.from({ length: 8 }, (_, i) => ({
      id: `n${i}`,
      name: `No pin ${i}`,
      city: null,
      country: null,
      pinned: false,
    }));
    await render(
      <template><CafesPage @cafes={{many}} @layout="groups" /></template>,
    );
    const page = new StudioCafesHarness(ember());
    assert.deepEqual(await page.groupHeads(), ['To fix 8']);
    assert.deepEqual(await page.rowsOf('To fix'), [
      'No pin 0',
      'No pin 1',
      'No pin 2',
      'No pin 3',
      'No pin 4',
      'Show all 8',
    ]);
    await page.showAll();
    assert.strictEqual((await page.rowsOf('To fix')).length, 8);
  });

  test('on a phone the search narrows the groups', async function (assert) {
    await render(
      <template><CafesPage @cafes={{CAFES}} @layout="groups" /></template>,
    );
    const page = new StudioCafesHarness(ember());
    await page.search('toronto');
    assert.deepEqual(await page.groupHeads(), ['Toronto, Canada 1']);
  });

  test('the name of each cafe links to its page', async function (assert) {
    await render(<template><CafesPage @cafes={{CAFES}} /></template>);
    const page = new StudioCafesHarness(ember());
    assert.strictEqual(await page.linkOf('Pilot'), '/studio/cafes/b');
  });
});
