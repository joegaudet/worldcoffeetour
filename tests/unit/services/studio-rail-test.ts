import { module, test } from 'qunit';
import { isRailScreen } from 'worldcoffeetour/services/studio-rail';

module('Unit | Service | studio-rail', function () {
  test('the Duo outer screen has the rail, in Safari and as an installed app', function (assert) {
    assert.true(isRailScreen(466, 680), 'Safari, with its bars');
    assert.true(isRailScreen(466, 760), 'installed, full height');
    assert.true(isRailScreen(430, 720), 'a little narrower');
  });

  test('other phones and tablets do not', function (assert) {
    assert.false(isRailScreen(390, 844), 'iPhone');
    assert.false(isRailScreen(440, 956), 'iPhone Pro Max');
    assert.false(isRailScreen(507, 1133), 'iPad split view');
    assert.false(isRailScreen(820, 1180), 'iPad');
    assert.false(isRailScreen(680, 466), 'the Duo in landscape');
  });
});
