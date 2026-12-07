import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render } from '@ember/test-helpers';
import MapIsland from 'worldcoffeetour/components/map-island';
import type { Pin } from 'worldcoffeetour/types';

const pins: Pin[] = [
  {
    slug: 'pace-coffee',
    title: 'Pace & "Co"',
    place: 'Santiago, Chile',
    rating: '5+',
    lat: -33.43,
    lng: -70.61,
  },
];

module('Integration | Component | map-island', function (hooks) {
  setupRenderingTest(hooks);

  test('it puts the pins in the props of the map, for the browser entry', async function (assert) {
    await render(
      <template>
        <MapIsland @pins={{pins}} @label="Map of the tour" />
      </template>,
    );
    const element = document.querySelector('[data-map-props]');
    assert.deepEqual(
      JSON.parse(element?.getAttribute('data-map-props') ?? ''),
      {
        pins,
        label: 'Map of the tour',
      },
    );
    assert.dom('[data-map-props] > .tour-map-root').exists();
  });

  test('it shows the count of pins before the map loads', async function (assert) {
    await render(
      <template><MapIsland @pins={{pins}} @label="Map" /></template>,
    );
    assert.dom('.tour-map-root').containsText('1 stop on the map');
  });
});
