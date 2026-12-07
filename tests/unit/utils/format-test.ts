import { module, test } from 'qunit';
import { stampDate, place, coords } from 'worldcoffeetour/utils/format';

module('Unit | Utility | format', function () {
  test('stampDate writes the date as a passport stamp', function (assert) {
    assert.strictEqual(stampDate('2024-01-16'), 'JAN 16 2024');
  });

  test('place joins the parts that exist', function (assert) {
    assert.strictEqual(place('Plateau', 'Montréal', null), 'Plateau, Montréal');
    assert.strictEqual(place(null, null, null), '');
  });

  test('coords writes the hemispheres', function (assert) {
    assert.strictEqual(coords(-33.44, -70.63), '33.44°S 70.63°W');
    assert.strictEqual(coords(null, 1), '');
  });
});
