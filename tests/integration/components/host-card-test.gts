import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render } from '@ember/test-helpers';
import type ApplicationInstance from '@ember/application/instance';
import HostCard from 'worldcoffeetour/components/host-card';

module('Integration | Component | host-card', function (hooks) {
  setupRenderingTest(hooks);
  hooks.beforeEach(function () {
    (this.owner as ApplicationInstance).setupRouter();
  });

  test('it introduces Joe with his photo, and links to About and Instagram', async function (assert) {
    await render(<template><HostCard /></template>);
    assert
      .dom('.host-card img')
      .hasAttribute('src', '/joe.jpg')
      .hasAttribute('alt', 'Joe Gaudet');
    assert.dom('.host-card b').hasText("Hi, I'm Joe.");
    assert.dom('.host-card a[href="/about"]').exists();
    assert
      .dom('.host-card a[href="https://www.instagram.com/joegaudet/"]')
      .hasAttribute('rel', 'noopener noreferrer');
  });
});
