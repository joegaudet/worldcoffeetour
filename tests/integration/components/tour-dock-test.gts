import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { find, render, waitUntil } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import TourDock from 'worldcoffeetour/components/tour-dock';
import type ApplicationInstance from '@ember/application/instance';
import { STOPS } from 'worldcoffeetour/tests/helpers/tour';
import { TourDockHarness } from 'worldcoffeetour/tests/harnesses/tour-dock.harness';

module('Integration | Component | tour-dock', function (hooks) {
  setupRenderingTest(hooks);
  hooks.beforeEach(function () {
    (this.owner as ApplicationInstance).setupRouter();
    localStorage.removeItem('wct-dock-mode');
    this.owner.lookup('service:tour').load(STOPS);
  });

  test('Regions lists everywhere and each region with its count, as links', async function () {
    await render(<template><TourDock /></template>);
    const dock = new TourDockHarness(ember());
    await dock.mode.should.equal('Regions');
    await dock.chips.should.deep.equal([
      'Everywhere 3',
      'Asia 2',
      'South America 1',
    ]);
    await dock.chipHrefs.should.deep.equal([
      '/',
      '/region/asia',
      '/region/south-america',
    ]);
  });

  test('in a place, Regions shows the cities of its region', async function () {
    this.owner.lookup('service:stage').place = {
      regionId: 'asia',
      cityId: 'tokyo-japan',
    };
    await render(<template><TourDock /></template>);
    const dock = new TourDockHarness(ember());
    await dock.chipHrefs.should.deep.equal([
      '/',
      '/region/asia',
      '/city/tokyo-japan',
    ]);
    await dock.currentChip.should.equal('Tokyo 2');
  });

  test('Timeline has one mark for each month with stops, and a dot for each month without', async function (assert) {
    this.owner.lookup('service:stage').current = 'glitch';
    await render(<template><TourDock /></template>);
    const dock = new TourDockHarness(ember());
    await dock.switchTo('Timeline');
    await dock.mode.should.equal('Timeline');
    // January 2024 to August 2025: 20 months, 2 with stops.
    await dock.months.should.deep.equal(['2024-01', '2025-08']);
    await dock.dots.should.equal(18);
    await dock.currentMonth.should.equal('2024-01');
    await dock.years.should.equal(2);
    await dock.gaps.should.deep.equal([]);
    assert.strictEqual(localStorage.getItem('wct-dock-mode'), 'timeline');
  });

  test('a mark is as tall as its count of stops', async function (assert) {
    await render(<template><TourDock /></template>);
    const dock = new TourDockHarness(ember());
    await dock.switchTo('Timeline');
    const [two, one] = await dock.markHeights();
    assert.true(two! > one!, `2 stops: ${two}px, 1 stop: ${one}px`);
  });

  test('whole years with no stop are one gap mark, not dots', async function () {
    const old = { ...STOPS[0]!, slug: 'old-stop', visited: '2015-03-02' };
    this.owner.lookup('service:tour').load([...STOPS, old]);
    await render(<template><TourDock /></template>);
    const dock = new TourDockHarness(ember());
    await dock.switchTo('Timeline');
    await dock.months.should.deep.equal(['2015-03', '2024-01', '2025-08']);
    await dock.gaps.should.deep.equal(['··· 8 yrs ···']);
    await dock.dots.should.equal(18);
    await dock.years.should.equal(3);
  });

  test('a mark goes to the first stop of its month, then to the next one', async function (assert) {
    const stage = this.owner.lookup('service:stage');
    const picked: string[] = [];
    stage.onPick = (stop) => {
      picked.push(stop.slug);
      stage.current = stop.slug;
    };
    await render(<template><TourDock /></template>);
    const dock = new TourDockHarness(ember());
    await dock.switchTo('Timeline');
    await dock.pickMonth('August 2025');
    await dock.pickMonth('January 2024');
    await dock.pickMonth('January 2024');
    await dock.pickMonth('January 2024');
    assert.deepEqual(picked, [
      'wip-coffee',
      'koffee-mameya',
      'glitch',
      'koffee-mameya',
    ]);
  });

  test('the pointer on a mark names its month above the dock', async function () {
    await render(<template><TourDock /></template>);
    const dock = new TourDockHarness(ember());
    await dock.switchTo('Timeline');
    await dock.readout.should.equal(null);
    await dock.hoverMonth('January 2024');
    await dock.readout.should.equal('January 2024 · 2 stops Tokyo');
  });

  test('Timeline centers the years and the marks, the stop in view too, on one line', async function (assert) {
    this.owner.lookup('service:stage').current = 'glitch';
    await render(<template><TourDock /></template>);
    const dock = new TourDockHarness(ember());
    await dock.switchTo('Timeline');
    const drift = await dock.centerDrift();
    assert.true(drift <= 1, `${drift}px off the center line`);
  });

  test('when the places do not fit, a "+N" chip opens a sheet with all of them', async function (assert) {
    // The fit measures text: a web font that an earlier test started to load must finish first.
    await document.fonts.ready;
    await render(<template><TourDock /></template>);
    const bar = find('.dock') as HTMLElement;
    // No width animation: the fit must measure the final width, not a frame on the way to it.
    bar.style.transition = 'none';
    bar.style.width = '240px';
    await waitUntil(() => find('.dock-more'));
    const dock = new TourDockHarness(ember());
    const shown = (await dock.chips()).length;
    const more = await dock.moreChip();
    assert.true(shown < 3, `${shown} chips show`);
    assert.strictEqual(more, `+${3 - shown}`);
    await dock.openMore();
    await dock.sheetPlaces.should.deep.equal([
      'Everywhere 3',
      'Asia 2',
      'South America 1',
    ]);
  });

  test('the two strips crossfade: the hidden one stays in the page but is inert', async function () {
    await render(<template><TourDock /></template>);
    const dock = new TourDockHarness(ember());
    await dock.hiddenStrip.should.equal('Timeline');
    await dock.switchTo('Timeline');
    await dock.hiddenStrip.should.equal('Regions');
  });
});
