import { module, test } from 'qunit';
import { isRailInset, railSwitch } from 'worldcoffeetour/services/studio-rail';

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
