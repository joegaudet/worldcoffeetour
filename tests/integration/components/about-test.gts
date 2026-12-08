import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import type ApplicationInstance from '@ember/application/instance';
import About from 'worldcoffeetour/templates/about';
import { AboutPageHarness } from 'worldcoffeetour/tests/harnesses/brand.harness';

module('Integration | Template | about', function (hooks) {
  setupRenderingTest(hooks);
  hooks.beforeEach(function () {
    (this.owner as ApplicationInstance).setupRouter();
  });

  test('the card has a link back to the globe, so it is clear how to close it', async function () {
    await render(<template><About /></template>);
    const about = new AboutPageHarness(ember());
    await about.backLink.should.equal('/');
  });
});
