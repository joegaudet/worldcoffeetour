import { module, test } from 'qunit';
import { setupTest } from 'worldcoffeetour/tests/helpers';

module('Unit | Service | theme', function (hooks) {
  setupTest(hooks);
  hooks.afterEach(() => {
    localStorage.removeItem('wct-theme');
    delete document.documentElement.dataset['theme'];
  });

  test('it starts from the theme that the head script set', function (assert) {
    document.documentElement.dataset['theme'] = 'light';
    const theme = this.owner.lookup('service:theme');
    assert.strictEqual(theme.current, 'light');
    assert.true(theme.mapStyle.includes('positron'));
  });

  test('toggle switches, saves the choice and sets the page theme', function (assert) {
    document.documentElement.dataset['theme'] = 'dark';
    const theme = this.owner.lookup('service:theme');
    theme.toggle();
    assert.strictEqual(theme.current, 'light');
    assert.strictEqual(localStorage.getItem('wct-theme'), 'light');
    assert.strictEqual(document.documentElement.dataset['theme'], 'light');
    assert.true(theme.mapStyle.includes('positron'));
    theme.toggle();
    assert.true(theme.mapStyle.includes('dark-matter'));
  });
});
