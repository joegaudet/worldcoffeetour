import { module, test } from 'qunit';
import { boundsOf } from 'worldcoffeetour/utils/map';

const pin = (lat: number, lng: number) => ({
  slug: 's',
  title: 'T',
  place: '',
  rating: null,
  lat,
  lng,
});

module('Unit | Utility | map', function () {
  test('boundsOf gives the south-west and north-east corners of the pins', function (assert) {
    assert.deepEqual(
      boundsOf([pin(49.28, -123.12), pin(-33.44, -70.63), pin(35.67, 139.7)]),
      [
        [-123.12, -33.44],
        [139.7, 49.28],
      ],
    );
  });
});
