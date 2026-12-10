import { module, test } from 'qunit';
import {
  isRailScreen,
  railOn,
  railSide,
  railStrip,
  railSwitch,
} from 'worldcoffeetour/services/studio-rail';

module('Unit | Service | studio-rail', function () {
  test('the Duo gives its outer screen as the screen, either way up', function (assert) {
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

  test('the strip is the screen past the page, for the way the phone is turned', function (assert) {
    assert.strictEqual(railStrip(466, 678, 382, 580), 84, 'closed, portrait');
    assert.strictEqual(railStrip(466, 678, 594, 406), 84, 'closed, landscape');
    assert.strictEqual(
      railStrip(466, 678, 951, 537),
      0,
      'open: wider than the screen',
    );
    assert.strictEqual(railStrip(466, 678, 466, 678), 0, 'no strip');
    assert.strictEqual(railStrip(390, 844, 390, 700), 0, 'not a Duo');
  });

  test('the installed app puts the studio rail in the strip; Safari keeps its own', function (assert) {
    assert.true(railOn(84, true, 'auto'), 'installed');
    assert.false(railOn(84, false, 'auto'), 'Safari');
    assert.false(railOn(0, true, 'auto'), 'no strip');
  });

  test('the switch sets the rail by hand', function (assert) {
    assert.true(railOn(0, false, 'on'));
    assert.false(railOn(84, true, 'off'));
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

  test('?rail=probe is gone: it keeps the switch, with no probe', function (assert) {
    assert.deepEqual(railSwitch('?rail=probe', 'on'), {
      mode: 'on',
      keep: 'on',
    });
  });

  test('the strip is on the left only with the phone turned 90°', function (assert) {
    // Measured on the Duo: closed at 90° the strip is on the camera side, at the left.
    assert.strictEqual(railSide(90), 'left');
    assert.strictEqual(railSide(270), 'right');
    assert.strictEqual(railSide(0), 'right');
    assert.strictEqual(railSide(undefined), 'right');
  });

  test('?rail=debug shows the readout and keeps the switch', function (assert) {
    assert.deepEqual(railSwitch('?rail=debug', 'on'), {
      mode: 'on',
      keep: 'on',
      debug: true,
    });
  });
});
