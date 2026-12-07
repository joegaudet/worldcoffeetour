import { module, test } from 'qunit';
import { arc, nearest } from 'worldcoffeetour/utils/geo';

const points = [
  { id: 'tokyo', lng: 139.7, lat: 35.7 },
  { id: 'vancouver', lng: -123.1, lat: 49.3 },
  { id: 'seattle', lng: -122.3, lat: 47.6 },
];
// A flat screen for the test: one degree is one pixel.
const flat = ([lng, lat]: [number, number]) => ({ x: lng, y: -lat });

module('Unit | Utility | geo', function () {
  test('arc gives the angle between two places on the globe, in degrees', function (assert) {
    assert.strictEqual(Math.round(arc([0, 0], [90, 0])), 90);
    assert.strictEqual(Math.round(arc([0, 90], [0, -90])), 180);
    assert.strictEqual(Math.round(arc([-123.1, 49.3], [-123.1, 49.3])), 0);
  });

  test('nearest is the point closest to the middle of the screen', function (assert) {
    const hit = nearest(points, [-122.5, 48], flat, { x: -122.5, y: -48 });
    assert.strictEqual(hit?.id, 'seattle');
  });

  test('nearest skips the far side of the globe, which you cannot see', function (assert) {
    // On a globe, a far-side point can project close to the middle of the screen.
    const far = { id: 'opposite', lng: 57.5, lat: -48 };
    const fold = ([lng, lat]: [number, number]) =>
      lng === far.lng ? { x: -122.5, y: -48 } : flat([lng, lat]);
    const hit = nearest([...points, far], [-122.5, 48], fold, {
      x: -122.5,
      y: -48,
    });
    assert.strictEqual(hit?.id, 'seattle');
  });

  test('nearest is null when no point is on the near side', function (assert) {
    assert.strictEqual(
      nearest([points[0]!], [-60, 0], flat, { x: -60, y: 0 }),
      null,
    );
  });
});
