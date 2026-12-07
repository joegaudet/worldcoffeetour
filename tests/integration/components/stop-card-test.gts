import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render } from '@ember/test-helpers';
import StopCard from 'worldcoffeetour/components/stop-card';

const stop = {
  slug: 'pace-coffee',
  title: 'Pace Coffee',
  rating: '5+' as const,
  visitedOn: '2025-08-22',
  city: 'Santiago',
  country: 'Chile',
  continent: 'South America',
  photo: 'https://example.com/p.jpg',
  lat: -33.43,
  lng: -70.61,
};

module('Integration | Component | stop-card', function (hooks) {
  setupRenderingTest(hooks);

  test('it links to the old stop URL and shows the rating', async function (assert) {
    await render(<template><StopCard @stop={{stop}} /></template>);
    assert.dom('a.stop').hasAttribute('href', '/coffee/pace-coffee/');
    assert.dom('h4').hasText('Pace Coffee');
    assert.dom('small').hasText('SANTIAGO · AUG 22 2025');
    assert.dom('.crema').hasAttribute('data-r', '5+');
    assert.dom('.crema-label').hasText('5+');
    assert.dom('img').hasAttribute('src', 'https://example.com/p.jpg');
  });

  test('it shows no meter for a stop with no rating', async function (assert) {
    const unrated = { ...stop, rating: null };
    await render(<template><StopCard @stop={{unrated}} /></template>);
    assert.dom('.crema').doesNotExist();
  });
});
