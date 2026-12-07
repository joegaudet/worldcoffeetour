import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render, click } from '@ember/test-helpers';
import TourDock from 'worldcoffeetour/components/tour-dock';
import type ApplicationInstance from '@ember/application/instance';
import { STOPS } from 'worldcoffeetour/tests/helpers/tour';

module('Integration | Component | tour-dock', function (hooks) {
  setupRenderingTest(hooks);
  hooks.beforeEach(function () {
    (this.owner as ApplicationInstance).setupRouter();
    localStorage.removeItem('wct-dock-mode');
    this.owner.lookup('service:tour').load(STOPS);
  });

  test('Regions lists everywhere and each region with its count, as links', async function (assert) {
    await render(<template><TourDock /></template>);
    assert.dom('[data-mode="regions"]').hasAttribute('aria-pressed', 'true');
    assert.dom('.dock-chip').exists({ count: 3 });
    assert.dom('.dock-chip:nth-child(1)').hasText('Everywhere 3');
    assert
      .dom('.dock-chip:nth-child(2)')
      .hasText('Asia 2')
      .hasAttribute('href', '/region/asia');
  });

  test('in a place, Regions shows the cities of its region', async function (assert) {
    this.owner.lookup('service:stage').place = {
      regionId: 'asia',
      cityId: 'tokyo-japan',
    };
    await render(<template><TourDock /></template>);
    assert.dom('.dock-back').hasAttribute('href', '/');
    assert.dom('.dock-chip[aria-current]').hasText('Tokyo 2');
  });

  test('Timeline has one mark for each stop, oldest first, and marks the stop in view', async function (assert) {
    this.owner.lookup('service:stage').current = 'glitch';
    await render(<template><TourDock /></template>);
    await click('[data-mode="timeline"]');
    assert.dom('[data-mode="timeline"]').hasAttribute('aria-pressed', 'true');
    assert.dom('.dock-tick').exists({ count: 3 });
    assert
      .dom('.dock-tick:first-of-type')
      .hasAttribute('data-slug', 'koffee-mameya');
    assert.dom('.dock-tick[aria-current]').hasAttribute('data-slug', 'glitch');
    assert.dom('.dock-year').exists({ count: 2 });
    assert.strictEqual(localStorage.getItem('wct-dock-mode'), 'timeline');
  });
});
