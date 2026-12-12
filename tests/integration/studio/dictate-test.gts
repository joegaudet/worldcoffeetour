import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render, settled } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import Dictate from '../../../studio/dictate';
import type { DirectAnswer } from '../../../studio/capture-page';
import { fakeDevices } from 'worldcoffeetour/tests/helpers/fake-devices';
import { StudioDictateHarness } from 'worldcoffeetour/tests/harnesses/studio-dictate.harness';

module('Integration | Studio | dictate', function (hooks) {
  setupRenderingTest(hooks);
  let restore: () => Promise<void>;
  hooks.beforeEach(function () {
    restore = fakeDevices();
  });
  hooks.afterEach(async function () {
    await restore();
  });

  const setup = async (answer: DirectAnswer) => {
    const takes: Blob[] = [];
    const speech = (take: Blob) => (takes.push(take), Promise.resolve(answer));
    await render(
      <template>
        <Dictate @onSpeech={{speech}}>
          <div><textarea aria-label="Caption">A slow morning.</textarea></div>
          <div><textarea aria-label="Story"></textarea></div>
          <div><input aria-label="Title" /></div>
        </Dictate>
      </template>,
    );
    return { page: new StudioDictateHarness(ember()), takes };
  };

  test('each long text field has a microphone; a short field has none', async function () {
    const { page } = await setup({ ok: true, text: '' });
    await page.buttons.should.deep.equal([
      'Dictate into Caption',
      'Dictate into Story',
    ]);
  });

  test('a tap listens, the next tap stops, and the words go into the field with no fillers', async function (assert) {
    const { page, takes } = await setup({
      ok: true,
      text: 'Um, the second cup was a natural from Panama.',
    });
    await page.tap('Story');
    await page.status.should.contain('Listening');
    assert.false(await page.enabled('Caption'), 'one field listens at a time');
    await page.tap('Story');
    await settled();
    assert.strictEqual(takes.length, 1, 'the recording goes to the server');
    assert.strictEqual(
      await page.value('Story'),
      'The second cup was a natural from Panama.',
    );
    await page.status.should.equal('');
    assert.true(await page.enabled('Caption'));
  });

  test('the words go in after the text that the field has', async function (assert) {
    const { page } = await setup({ ok: true, text: 'Four cups.' });
    await page.tap('Caption');
    await page.tap('Caption');
    await settled();
    assert.strictEqual(
      await page.value('Caption'),
      'A slow morning. Four cups.',
    );
  });

  test('an error of the server shows at the field, and the text stays', async function (assert) {
    const { page } = await setup({
      ok: false,
      message: 'The narration is not set up on this server.',
    });
    await page.tap('Caption');
    await page.tap('Caption');
    await settled();
    await page.status.should.equal(
      'The narration is not set up on this server.',
    );
    assert.strictEqual(await page.value('Caption'), 'A slow morning.');
  });
});
