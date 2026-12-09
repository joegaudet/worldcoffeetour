import { module, test } from 'qunit';
import { isRailInset } from 'worldcoffeetour/services/studio-rail';

module('Unit | Service | studio-rail', function () {
  test('the Duo puts its rail in a safe area at one side only', function (assert) {
    assert.true(isRailInset(0, 84), 'the Duo, portrait and landscape');
    assert.true(isRailInset(84, 0), 'a rail at the left');
  });

  test('other screens do not have a rail', function (assert) {
    assert.false(isRailInset(0, 0), 'an iPhone in portrait, a desktop');
    assert.false(isRailInset(47, 47), 'an iPhone in landscape');
    assert.false(
      isRailInset(59, 59),
      'an iPhone with the Dynamic Island in landscape',
    );
    assert.false(isRailInset(0, 12), 'a small inset');
  });
});
