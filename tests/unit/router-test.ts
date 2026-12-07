import { module, test } from 'qunit';
import { setupTest } from 'worldcoffeetour/tests/helpers';
import type ApplicationInstance from '@ember/application/instance';

module('Unit | Router', function (hooks) {
  setupTest(hooks);

  test('an old stop URL with the end slash opens the stop, not the 404 page', function (assert) {
    (this.owner as ApplicationInstance).setupRouter();
    const router = this.owner.lookup('service:router');
    const info = router.recognize('/coffee/wip-coffee/');
    assert.strictEqual(info?.name, 'coffee');
    assert.deepEqual(info?.params, { slug: 'wip-coffee' });
  });
});
