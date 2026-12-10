import { module, test } from 'qunit';
import { setupTest } from 'worldcoffeetour/tests/helpers';

module('Unit | Service | studio-lists', function (hooks) {
  setupTest(hooks);

  test('the first read waits for the server; the next read gives the last data at once, then the new data', async function (assert) {
    const lists = this.owner.lookup('service:studio-lists');
    let n = 0;
    const first = await lists.read('posts', () => Promise.resolve(++n));
    assert.strictEqual(first?.value, 1, 'from the server');

    let answer: (value: number) => void = () => {};
    const slow = () => new Promise<number>((resolve) => (answer = resolve));
    const next = await lists.read('posts', slow);
    assert.strictEqual(next?.value, 1, 'the last data, with no wait');
    answer(2);
    await Promise.resolve();
    assert.strictEqual(next?.value, 2, 'then the new data');
  });

  test('a load that cannot answer gives nothing, and keeps the last data', async function (assert) {
    const lists = this.owner.lookup('service:studio-lists');
    assert.strictEqual(
      await lists.read('posts', () => Promise.resolve(undefined)),
      undefined,
    );
    await lists.read('posts', () => Promise.resolve('a'));
    const kept = await lists.read('posts', () => Promise.resolve(undefined));
    assert.strictEqual(kept?.value, 'a');
  });

  test('after clear, the next read waits for the server again', async function (assert) {
    const lists = this.owner.lookup('service:studio-lists');
    await lists.read('posts', () => Promise.resolve('old'));
    lists.clear();
    const fresh = await lists.read('posts', () => Promise.resolve('new'));
    assert.strictEqual(fresh?.value, 'new');
  });
});
