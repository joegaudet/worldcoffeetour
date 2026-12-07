import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render, rerender, triggerEvent } from '@ember/test-helpers';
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

/** A touch swipe on the front card, `dy` pixels down (negative: up). */
async function swipe(dy: number) {
  const card = '.rolodex-card[data-front]';
  const at = { pointerType: 'touch', pointerId: 1, clientX: 100 };
  await triggerEvent(card, 'pointerdown', { ...at, clientY: 300 });
  await triggerEvent(card, 'pointermove', { ...at, clientY: 300 + dy });
  await triggerEvent(card, 'pointerup', { ...at, clientY: 300 + dy });
}

module('Integration | Component | rolodex', function (hooks) {
  setupRenderingTest(hooks);

  test('the stop in view is the front card; the cards behind it are inert', async function () {
    const { deck } = await setup(1);
    await deck.front.should.equal('Open Glitch Coffee, Tokyo');
    await deck.position.should.equal('2 / 3');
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

  test('before the tour starts, the front card starts it at the first stop', async function (assert) {
    const { state, deck } = await setup(-1);
    await deck.front.should.equal('Start the tour at Koffee Mameya, Tokyo');
    await deck.position.should.equal('3 stops');
    await deck.open();
    assert.deepEqual(state.moves, [0]);
    assert.deepEqual(state.opened, []);
  });
});
