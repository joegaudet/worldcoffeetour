import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import {
  clearRender,
  render,
  rerender,
  triggerEvent,
} from '@ember/test-helpers';
import { tracked } from '@glimmer/tracking';
import { ember } from '@harnessed-ts/ember';
import Rolodex from 'worldcoffeetour/components/rolodex';
import { buildTour } from 'worldcoffeetour/utils/tour';
import type { Stop } from 'worldcoffeetour/utils/tour';
import { STOPS } from 'worldcoffeetour/tests/helpers/tour';
import { RolodexHarness } from 'worldcoffeetour/tests/harnesses/rolodex.harness';

// Oldest first: Koffee Mameya, Glitch, WIP Coffee.
const stops = buildTour(STOPS).timeline;

class State {
  @tracked index: number;
  moves: number[] = [];
  opened: string[] = [];
  constructor(index: number) {
    this.index = index;
  }
  onIndex = (i: number) => {
    this.moves.push(i);
    this.index = i;
  };
  onOpen = (stop: Stop) => {
    this.opened.push(stop.slug);
  };
}

async function setup(index: number) {
  const state = new State(index);
  await render(
    <template>
      <Rolodex
        @stops={{stops}}
        @index={{state.index}}
        @onIndex={{state.onIndex}}
        @onOpen={{state.onOpen}}
      />
    </template>,
  );
  return { state, deck: new RolodexHarness(ember()) };
}

/**
 * A touch drag on the front card, `dy` pixels down (negative: up). With `pause`, the finger
 * stays before it goes up: a slow drag. With no pause it is a flick, and the drum spins on.
 */
async function swipe(dy: number, { pause = true } = {}) {
  const card = '.rolodex-card[data-front]';
  const at = { pointerType: 'touch', pointerId: 1, clientX: 100 };
  await triggerEvent(card, 'pointerdown', { ...at, clientY: 300 });
  await triggerEvent(card, 'pointermove', { ...at, clientY: 300 + dy });
  if (pause) await new Promise((done) => setTimeout(done, 150));
  await triggerEvent(card, 'pointerup', { ...at, clientY: 300 + dy });
}

module('Integration | Component | rolodex', function (hooks) {
  setupRenderingTest(hooks);

  test('the stop in view is the front card; the cards behind it are inert', async function () {
    const { deck } = await setup(1);
    await deck.front.should.equal('Open Glitch Coffee, Tokyo');
    await deck.position.should.equal('2 / 3');
  });

  test('a drum at rest goes away with no call to the frames of the browser (the server has none)', async function (assert) {
    await setup(1);
    const real = globalThis.cancelAnimationFrame;
    const calls: number[] = [];
    globalThis.cancelAnimationFrame = (id) => calls.push(id);
    try {
      await clearRender();
    } finally {
      globalThis.cancelAnimationFrame = real;
    }
    assert.deepEqual(calls, []);
  });

  test('the buttons flip one stop and stop at the ends', async function (assert) {
    const { state, deck } = await setup(0);
    await deck.enabledButtons.should.deep.equal(['Next stop']);
    await deck.next();
    await deck.front.should.equal('Open Glitch Coffee, Tokyo');
    await deck.previous();
    assert.deepEqual(state.moves, [1, 0]);
  });

  test('the wheel over the deck flips one stop for each notch', async function (assert) {
    const { state } = await setup(0);
    await triggerEvent('.rolodex', 'wheel', { deltaY: 120 });
    await triggerEvent('.rolodex', 'wheel', { deltaY: -120 });
    assert.deepEqual(state.moves, [1, 0]);
  });

  test('a swipe up flips to the next stop and does not open it; a tap opens it', async function (assert) {
    const { state, deck } = await setup(1);
    await swipe(-80);
    assert.deepEqual(state.moves, [2]);
    assert.deepEqual(state.opened, []);
    await rerender();
    await deck.open();
    assert.deepEqual(state.opened, ['wip-coffee']);
  });

  test('a flick spins the drum past more than one stop, and the map gets only the stop where it rests', async function (assert) {
    const { state, deck } = await setup(0);
    await swipe(-80, { pause: false });
    assert.deepEqual(state.moves, [2], 'one move, to the last stop');
    await deck.position.should.equal('3 / 3');
  });

  test('wheel notches that come fast are one move for the map', async function (assert) {
    const { state } = await setup(0);
    void triggerEvent('.rolodex', 'wheel', { deltaY: 120 });
    await triggerEvent('.rolodex', 'wheel', { deltaY: 120 });
    assert.deepEqual(state.moves, [2]);
  });

  test('before the tour starts, the front card starts it at the first stop', async function (assert) {
    const { state, deck } = await setup(-1);
    await deck.front.should.equal('Start the tour at Koffee Mameya, Tokyo');
    await deck.position.should.equal('3 stops');
    await deck.open();
    assert.deepEqual(state.moves, [0]);
    assert.deepEqual(state.opened, []);
  });
});
