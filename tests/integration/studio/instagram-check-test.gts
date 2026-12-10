import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { click, render } from '@ember/test-helpers';
import InstagramCheck, {
  type SyncAnswer,
} from '../../../studio/instagram-check';

// The page shows the message: the button can be in the rail of the shell, which has no room.
let message = '';
const say = (text: string) => (message = text);
const status = () => message;

module('Integration | Studio | instagram check', function (hooks) {
  setupRenderingTest(hooks);

  test('it runs the sync and names the new drafts', async function (assert) {
    let runs = 0;
    const check = () => {
      runs++;
      return Promise.resolve<SyncAnswer>({
        ok: true,
        result: {
          checked: 22,
          added: [
            { id: 'a', slug: 'a', title: 'Cafe Ojo' },
            { id: 'b', slug: 'b', title: 'Pilot' },
          ],
          failed: ['Photo 2 of b: HTTP 403'],
          more: true,
        },
      });
    };
    await render(
      <template>
        <InstagramCheck @onCheck={{check}} @onMessage={{say}} />
      </template>,
    );
    await click('[data-testid="instagram-check"]');
    assert.strictEqual(runs, 1);
    assert.strictEqual(
      status(),
      'Added 2 drafts from Instagram: Cafe Ojo, Pilot. 1 photo did not copy. More posts wait: check again.',
    );
  });

  test('it says when there is nothing new, and gives an error as it is', async function (assert) {
    let answer: SyncAnswer = {
      ok: true,
      result: { checked: 22, added: [], failed: [], more: false },
    };
    const check = () => Promise.resolve(answer);
    await render(
      <template>
        <InstagramCheck @onCheck={{check}} @onMessage={{say}} />
      </template>,
    );
    await click('[data-testid="instagram-check"]');
    assert.strictEqual(
      status(),
      'No new #worldcoffeetour posts on Instagram (22 checked).',
    );
    answer = { ok: false, message: 'Instagram is not set up.' };
    await click('[data-testid="instagram-check"]');
    assert.strictEqual(status(), 'Instagram is not set up.');
  });
});
