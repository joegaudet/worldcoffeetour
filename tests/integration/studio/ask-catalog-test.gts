import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import { Render, type ActionHandler } from '@ember-marquetry/ember';
import type { Spec } from '@ember-marquetry/core';
import { questionSpec } from '../../../studio/ask/catalog';
import { askRegistry, catalog, photosOf } from '../../../studio/ask/registry';
import type { StudioPostDetail } from '../../../studio/types';
import {
  AskChipsHarness,
  AskDraftHarness,
  AskQuestionHarness,
} from 'worldcoffeetour/tests/harnesses/studio-ask.harness';

const photos: StudioPostDetail['photos'] = [
  {
    id: 'p1',
    url: '/p1.jpg',
    caption: 'Cortado',
    width: 10,
    height: 10,
    media_type: 'image/jpeg',
    poster_url: null,
  },
  {
    id: 'p2',
    url: '/p2.mp4',
    caption: null,
    width: 10,
    height: 10,
    media_type: 'video/mp4',
    poster_url: '/p2.jpg',
  },
];
const registry = askRegistry(photosOf(photos));

const cortado = questionSpec({
  photoId: 'p1',
  question: 'And the cortado itself?',
  why: 'From your cortado shot.',
  options: ['Silky milk', 'The rosetta', 'Not too sweet'],
  kind: 'like',
});

module('Integration | Studio | ask catalog', function (hooks) {
  setupRenderingTest(hooks);

  test('a photo question shows the photo, the question and the chips with the capture classes', async function (assert) {
    await render(
      <template>
        <Render @spec={{cortado}} @catalog={{catalog}} @registry={{registry}} />
      </template>,
    );
    const q = new AskQuestionHarness(ember());
    await q.question.should.equal('And the cortado itself?');
    await q.questionClass.should.equal('capture-title');
    await q.photo.should.deep.equal({ src: '/p1.jpg', name: 'Cortado' });
    await q.why.should.equal('From your cortado shot.');
    await q.cardClass.should.contain('capture-card');
    await q.chips.should.deep.equal([
      'Silky milk',
      'The rosetta',
      'Not too sweet',
    ]);
    assert.strictEqual(await q.chipClass('Silky milk'), 'capture-quick-button');
  });

  test('a clip shows its poster, named by its place on the post', async function () {
    const clip = questionSpec({
      photoId: 'p2',
      question: 'The room?',
      why: '',
      options: ['Calm'],
      kind: 'like',
    });
    await render(
      <template>
        <Render @spec={{clip}} @catalog={{catalog}} @registry={{registry}} />
      </template>,
    );
    await new AskQuestionHarness(ember()).photo.should.deep.equal({
      src: '/p2.jpg',
      name: 'Clip 2',
    });
  });

  test('a photo id that is not on the post shows nothing', async function () {
    const stranger = questionSpec({
      photoId: 'https://example.com/x.jpg',
      question: 'Who is this?',
      why: '',
      options: ['A friend'],
      kind: 'like',
    });
    await render(
      <template>
        <Render
          @spec={{stranger}}
          @catalog={{catalog}}
          @registry={{registry}}
        />
      </template>,
    );
    await new AskQuestionHarness(ember()).isAbsent.should.equal(true);
  });

  test('a chip tap starts the like action with the chip, the photo and the kind', async function (assert) {
    const likes: unknown[] = [];
    const actions: Record<string, ActionHandler> = {
      like: (_params, { detail }) => void likes.push(detail),
    };
    await render(
      <template>
        <Render
          @spec={{cortado}}
          @catalog={{catalog}}
          @registry={{registry}}
          @actions={{actions}}
        />
      </template>,
    );
    const q = new AskQuestionHarness(ember());
    await q.tap('The rosetta');
    await q.tap('Silky milk');
    await q.tap('The rosetta');
    await q.pressed.should.deep.equal(['Silky milk', 'The rosetta']);
    assert.deepEqual(likes, [
      { text: 'The rosetta', photoId: 'p1', kind: 'like' },
      { text: 'Silky milk', photoId: 'p1', kind: 'like' },
    ]);
  });

  test('LikeChips: a tap starts the like action', async function (assert) {
    const spec: Spec = {
      root: 'chips',
      elements: {
        chips: {
          type: 'LikeChips',
          props: { options: ['Slow', 'Loud'], photoId: null, kind: 'dislike' },
          on: { like: { action: 'like' } },
        },
      },
      state: {},
    };
    const likes: unknown[] = [];
    const actions: Record<string, ActionHandler> = {
      like: (_params, { detail }) => void likes.push(detail),
    };
    await render(
      <template>
        <Render
          @spec={{spec}}
          @catalog={{catalog}}
          @registry={{registry}}
          @actions={{actions}}
        />
      </template>,
    );
    const chips = new AskChipsHarness(ember());
    assert.strictEqual(await chips.chipClass('Loud'), 'capture-quick-button');
    await chips.tap('Loud');
    assert.deepEqual(likes, [{ text: 'Loud', photoId: null, kind: 'dislike' }]);
  });

  test('CopyDraft: each line from an answer has a Drop that starts the drop action', async function (assert) {
    const mark = {
      text: 'a bit chocolatey',
      source: { source: 'ask', likeId: 'l1', photoId: 'p1' },
    };
    const spec: Spec = {
      root: 'draft',
      elements: {
        draft: {
          type: 'CopyDraft',
          props: { caption: 'Smooth.', story: 'Really smooth.', marks: [mark] },
          on: { drop: { action: 'drop' } },
        },
      },
      state: {},
    };
    const drops: unknown[] = [];
    const actions: Record<string, ActionHandler> = {
      drop: (_params, { detail }) => void drops.push(detail),
    };
    await render(
      <template>
        <Render
          @spec={{spec}}
          @catalog={{catalog}}
          @registry={{registry}}
          @actions={{actions}}
        />
      </template>,
    );
    const draft = new AskDraftHarness(ember());
    await draft.text.should.equal('a bit chocolatey Drop');
    await draft.drop('a bit chocolatey');
    assert.deepEqual(drops, [mark]);
  });
});
