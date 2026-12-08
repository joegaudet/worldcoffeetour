import { module, test } from 'qunit';
import { setupTest } from 'worldcoffeetour/tests/helpers';
import { STOPS } from 'worldcoffeetour/tests/helpers/tour';

module('Unit | Service | palette', function (hooks) {
  setupTest(hooks);

  test('openCommand opens the palette at the first step of that command', function (assert) {
    this.owner.lookup('service:tour').load(STOPS);
    const palette = this.owner.lookup('service:palette');
    palette.openCommand('app.suggest');
    assert.strictEqual(palette.machine?.command?.id, 'app.suggest');
  });
});
