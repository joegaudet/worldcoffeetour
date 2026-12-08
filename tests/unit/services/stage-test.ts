import { module, test } from 'qunit';
import { setupTest } from 'worldcoffeetour/tests/helpers';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type { Stop } from 'worldcoffeetour/utils/tour';

const stop = (slug: string, lng: number, lat: number, cityId: string) =>
  ({ slug, lng, lat, regionId: 'asia', cityId }) as Stop;

const ASIA = [
  stop('tokyo', 139.7, 35.7, 'tokyo'),
  stop('kowloon', 114.2, 22.3, 'hong-kong'),
  stop('seoul', 127, 37.6, 'seoul'),
];

/** A map that records its camera calls, with no WebGL. */
function fakeMap() {
  const fits: { bounds: unknown; options: Record<string, unknown> }[] = [];
  const map = {
    on() {},
    fitBounds(bounds: unknown, options: Record<string, unknown>) {
      fits.push({ bounds, options });
    },
  } as unknown as MapLibreMap;
  return { map, fits };
}

module('Unit | Service | stage', function (hooks) {
  setupTest(hooks);

  test('showSet fits the camera to the stops of the set, and keeps their region in view', function (assert) {
    const stage = this.owner.lookup('service:stage');
    const { map, fits } = fakeMap();
    stage.attach(map);
    stage.showSet(ASIA);
    assert.strictEqual(fits.length, 1);
    assert.deepEqual(fits[0]?.bounds, [
      [114.2, 22.3],
      [139.7, 37.6],
    ]);
    assert.deepEqual(stage.place, { regionId: 'asia', cityId: null });
    assert.strictEqual(stage.current, null);
  });

  test('a set in one city keeps the city in view', function (assert) {
    const stage = this.owner.lookup('service:stage');
    stage.attach(fakeMap().map);
    stage.showSet([ASIA[0]!, { ...ASIA[0]!, slug: 'tokyo-2' }]);
    assert.deepEqual(stage.place, { regionId: 'asia', cityId: 'tokyo' });
  });

  test('before the map loads, the fit waits for it', function (assert) {
    const stage = this.owner.lookup('service:stage');
    stage.showSet(ASIA);
    const { map, fits } = fakeMap();
    stage.attach(map);
    assert.strictEqual(fits.length, 1);
  });
});
