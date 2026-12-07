import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render } from '@ember/test-helpers';
import PassportStamp from 'worldcoffeetour/components/passport-stamp';

module('Integration | Component | passport-stamp', function (hooks) {
  setupRenderingTest(hooks);

  test('the full stamp has the ring text with the cup count, around the photo', async function (assert) {
    await render(
      <template><PassportStamp @full={{true}} @cups={{71}} /></template>,
    );
    assert
      .dom('svg.stamp')
      .hasAttribute('role', 'img')
      .hasAttribute('aria-label', 'World Coffee Tour');
    assert
      .dom('svg.stamp textPath')
      .hasText('WORLD COFFEE TOUR · SINCE 2015 · 71 CUPS ·');
    assert.dom('svg.stamp image').hasAttribute('href', '/joe.jpg');
  });

  test('the small stamp is the photo in the ring, with no text, and decorative', async function (assert) {
    await render(<template><PassportStamp /></template>);
    assert.dom('svg.stamp').hasAttribute('aria-hidden', 'true');
    assert.dom('svg.stamp textPath').doesNotExist();
    assert.dom('svg.stamp image').exists();
  });
});
