import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import type ApplicationInstance from '@ember/application/instance';
import SiteMenu from 'worldcoffeetour/components/site-menu';
import { SiteMenuHarness } from 'worldcoffeetour/tests/harnesses/site-menu.harness';

module('Integration | Component | site-menu', function (hooks) {
  setupRenderingTest(hooks);
  hooks.beforeEach(function () {
    (this.owner as ApplicationInstance).setupRouter();
    document.documentElement.dataset['theme'] = 'dark';
  });

  test('it opens a menu with the pages, Instagram and the theme switch', async function () {
    await render(<template><SiteMenu /></template>);
    const menu = new SiteMenuHarness(ember());
    await menu.isOpen.should.be.false();
    await menu.toggle();
    await menu.isOpen.should.be.true();
    await menu.items.should.deep.equal([
      'Tour',
      'About',
      'Suggest a cafe',
      'Instagram ↗',
      'Light mode',
    ]);
    await menu.links.should.deep.equal({
      Tour: '/',
      About: '/about',
      'Instagram ↗': 'https://www.instagram.com/joegaudet/',
    });
  });

  test('the theme item switches the theme and closes the menu', async function (assert) {
    await render(<template><SiteMenu /></template>);
    const menu = new SiteMenuHarness(ember());
    await menu.toggle();
    await menu.choose('Light mode');
    assert.strictEqual(document.documentElement.dataset['theme'], 'light');
    await menu.isOpen.should.be.false();
  });

  test('Suggest a cafe starts the command in the palette', async function (assert) {
    const started: string[] = [];
    this.owner.lookup('service:palette').openCommand = (id: string) =>
      started.push(id);
    await render(<template><SiteMenu /></template>);
    const menu = new SiteMenuHarness(ember());
    await menu.toggle();
    await menu.choose('Suggest a cafe');
    assert.deepEqual(started, ['app.suggest']);
  });

  test('Escape closes the menu', async function () {
    await render(<template><SiteMenu /></template>);
    const menu = new SiteMenuHarness(ember());
    await menu.toggle();
    await menu.escape();
    await menu.isOpen.should.be.false();
  });
});
