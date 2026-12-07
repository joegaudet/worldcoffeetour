import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import type ApplicationInstance from '@ember/application/instance';
import HostCard from 'worldcoffeetour/components/host-card';
import { HostCardHarness } from 'worldcoffeetour/tests/harnesses/brand.harness';

module('Integration | Component | host-card', function (hooks) {
  setupRenderingTest(hooks);
  hooks.beforeEach(function () {
    (this.owner as ApplicationInstance).setupRouter();
  });

  test('it introduces Joe with his photo, and links to About and Instagram', async function () {
    await render(<template><HostCard /></template>);
    const card = new HostCardHarness(ember());
    await card.greeting.should.equal("Hi, I'm Joe.");
    await card.photo.should.equal('/joe.jpg');
    await card.aboutLink.should.equal('/about');
    await card.instagramLink.should.deep.equal({
      href: 'https://www.instagram.com/joegaudet/',
      rel: 'noopener noreferrer',
    });
  });
});
