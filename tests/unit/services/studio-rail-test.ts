import { module, test } from 'qunit';
import { railSwitch } from 'worldcoffeetour/services/studio-rail';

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
