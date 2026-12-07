import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import PassportStamp from 'worldcoffeetour/components/passport-stamp';
import { PassportStampHarness } from 'worldcoffeetour/tests/harnesses/brand.harness';

module('Integration | Component | passport-stamp', function (hooks) {
  setupRenderingTest(hooks);

  test('the full stamp has the ring text with the cup count, around the photo', async function () {
    await render(
      <template><PassportStamp @full={{true}} @cups={{71}} /></template>,
    );
    const stamp = new PassportStampHarness(ember());
    await stamp.name.should.equal('World Coffee Tour');
    await stamp.ringText.should.equal(
      'WORLD COFFEE TOUR · SINCE 2015 · 71 CUPS ·',
    );
    await stamp.photo.should.equal('/joe.jpg');
  });

  test('the small stamp is the photo in the ring, with no text, and decorative', async function () {
    await render(<template><PassportStamp /></template>);
    const stamp = new PassportStampHarness(ember());
    await stamp.name.should.be.null();
    await stamp.ringText.should.be.null();
    await stamp.photo.should.equal('/joe.jpg');
  });
});
