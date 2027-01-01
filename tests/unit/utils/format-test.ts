import { module, test } from 'qunit';
import {
  coords,
  countOf,
  cupsOf,
  listOf,
  place,
  stampDate,
} from 'worldcoffeetour/utils/format';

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

  test('a count and a rating of one have no plural', function (assert) {
    assert.deepEqual(
      [countOf(1, 'stop'), countOf(0, 'stop'), cupsOf('1'), cupsOf('5+')],
      ['1 stop', '0 stops', '1 cup', '5+ cups'],
    );
  });

  test('listOf writes a list as words', function (assert) {
    assert.deepEqual(
      [listOf([]), listOf(['a']), listOf(['a', 'b']), listOf(['a', 'b', 'c'])],
      ['', 'a', 'a and b', 'a, b and c'],
    );
  });
});
