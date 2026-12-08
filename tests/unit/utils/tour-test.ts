import { module, test } from 'qunit';
import { buildTour, slugify, type TourStop } from 'worldcoffeetour/utils/tour';

const stop = (over: Partial<TourStop>): TourStop => ({
  slug: 's',
  title: 'T',
  rating: '4',
  visited: '2024-01-01',
  caption: '',
  city: 'Tokyo',
  country: 'Japan',
  continent: 'Asia',
  lat: 35.6,
  lng: 139.7,
  ig: null,
  storyHtml: null,
  photos: [],
  ...over,
});

module('Unit | Utility | tour', function () {
  test('slugify makes URL ids', function (assert) {
    assert.strictEqual(slugify('Viña del Mar Chile'), 'vina-del-mar-chile');
  });

  test('cities: the city with the latest stop first, stops newest first', function (assert) {
    const tour = buildTour([
      stop({ slug: 'a', visited: '2024-01-16' }),
      stop({
        slug: 'b',
        city: 'Santiago',
        country: 'Chile',
        continent: 'South America',
        visited: '2025-08-22',
      }),
      stop({ slug: 'c', visited: '2024-01-20' }),
    ]);
    assert.deepEqual(
      tour.cities.map((c) => c.id),
      ['santiago-chile', 'tokyo-japan'],
    );
    assert.deepEqual(
      tour.cities[1]!.stops.map((s) => s.slug),
      ['c', 'a'],
    );
    assert.strictEqual(tour.bySlug.get('a')!.cityId, 'tokyo-japan');
  });

  test('regions: the region with the most stops first, with its cities', function (assert) {
    const tour = buildTour([
      stop({ slug: 'a' }),
      stop({ slug: 'b', visited: '2024-02-01' }),
      stop({
        slug: 'c',
        city: 'Dublin',
        country: 'Ireland',
        continent: 'Europe',
      }),
    ]);
    assert.deepEqual(
      tour.regions.map((r) => [r.id, r.stops.length]),
      [
        ['asia', 2],
        ['europe', 1],
      ],
    );
    assert.strictEqual(tour.bySlug.get('c')!.regionId, 'europe');
  });

  test('trips: one country within 12 days; a new country starts a new trip; newest first', function (assert) {
    const tour = buildTour([
      stop({ slug: 'osaka', city: 'Osaka', visited: '2024-01-18' }),
      stop({ slug: 'tokyo1', visited: '2024-01-16' }),
      stop({ slug: 'kyoto', city: 'Kyoto', visited: '2024-01-28' }),
      stop({
        slug: 'nyc',
        city: 'New York',
        country: 'United States',
        continent: 'North America',
        visited: '2024-01-30',
      }),
      stop({ slug: 'tokyo3', visited: '2024-03-01' }),
    ]);
    assert.deepEqual(
      tour.trips.map((t) => [t.name, t.stops.map((s) => s.slug)]),
      [
        ['Tokyo', ['tokyo3']],
        ['New York', ['nyc']],
        ['Japan', ['tokyo1', 'osaka', 'kyoto']],
      ],
    );
    assert.strictEqual(tour.trips[2]!.when, 'Jan 2024');
    assert.strictEqual(tour.trips[2]!.id, 'japan-2024-01');
  });

  test('timeline: all stops oldest first', function (assert) {
    const tour = buildTour([
      stop({ slug: 'new', visited: '2025-01-01' }),
      stop({ slug: 'old', visited: '2015-01-01' }),
    ]);
    assert.deepEqual(
      tour.timeline.map((s) => s.slug),
      ['old', 'new'],
    );
  });
});
