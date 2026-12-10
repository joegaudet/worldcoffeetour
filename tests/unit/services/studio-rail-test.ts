import { module, test } from 'qunit';
import {
  canDrawInRail,
  duoView,
  isRailScreen,
  railLayout,
  railSwitch,
} from 'worldcoffeetour/services/studio-rail';

module('Unit | Service | studio-rail', function () {
  test('the Duo gives its outer screen as the screen, closed or open', function (assert) {
    assert.true(isRailScreen(466, 678));
    assert.true(isRailScreen(678, 466));
  });

  test('other phones and tablets are not a Duo', function (assert) {
    assert.false(isRailScreen(390, 844), 'iPhone');
    assert.false(isRailScreen(440, 956), 'iPhone Pro Max');
    assert.false(isRailScreen(375, 667), 'iPhone SE');
    assert.false(isRailScreen(744, 1133), 'iPad mini');
    assert.false(isRailScreen(1024, 1366), 'iPad Pro');
  });

  test('the width of the page tells the closed view from the open view', function (assert) {
    assert.strictEqual(duoView(466, 678, 466), 'closed', 'closed, Safari');
    assert.strictEqual(duoView(466, 678, 951), 'open', 'open, landscape');
    assert.strictEqual(duoView(390, 844, 390), null, 'not a Duo');
  });

  test("closed in Safari: the rail is Safari's, so the page stops short of it", function (assert) {
    assert.deepEqual(railLayout('closed', false, 'auto'), {
      rail: false,
      fit: true,
    });
  });

  test('closed as the app: the studio puts its menu and actions in the rail', function (assert) {
    assert.deepEqual(railLayout('closed', true, 'auto'), {
      rail: true,
      fit: false,
    });
  });

  test('open, or not a Duo: no rail', function (assert) {
    assert.deepEqual(railLayout('open', false, 'auto'), {
      rail: false,
      fit: false,
    });
    assert.deepEqual(railLayout('open', true, 'auto'), {
      rail: false,
      fit: false,
    });
    assert.deepEqual(railLayout(null, true, 'auto'), {
      rail: false,
      fit: false,
    });
  });

  test('the rail is free to draw in when the page can see all of its width', function (assert) {
    assert.false(
      canDrawInRail(382, 466, false),
      'Safari: its rail hides 84 px',
    );
    assert.true(canDrawInRail(466, 466, false), 'the app: nothing hidden');
    assert.true(canDrawInRail(382, 466, true), 'the app says so itself');
  });

  test('the switch sets the rail by hand', function (assert) {
    assert.deepEqual(railLayout('open', false, 'on'), {
      rail: true,
      fit: false,
    });
    assert.deepEqual(railLayout('closed', false, 'off'), {
      rail: false,
      fit: true,
    });
  });
});

module('Unit | Service | studio-rail | the switch', function () {
  test('?rail= sets the switch, and the device keeps it', function (assert) {
    assert.deepEqual(railSwitch('?rail=on', null), { mode: 'on', keep: 'on' });
    assert.deepEqual(railSwitch('?rail=off', 'on'), {
      mode: 'off',
      keep: 'off',
    });
    assert.deepEqual(railSwitch('?rail=auto', 'on'), {
      mode: 'auto',
      keep: null,
    });
  });

  test('without ?rail= the kept switch holds, else auto', function (assert) {
    assert.deepEqual(railSwitch('', 'on'), { mode: 'on', keep: 'on' });
    assert.deepEqual(railSwitch('?x=1', null), { mode: 'auto', keep: null });
    assert.deepEqual(railSwitch('', 'nonsense'), { mode: 'auto', keep: null });
  });

  test('?rail=debug shows the readout and keeps the switch', function (assert) {
    assert.deepEqual(railSwitch('?rail=debug', 'on'), {
      mode: 'on',
      keep: 'on',
      debug: true,
    });
  });
});
