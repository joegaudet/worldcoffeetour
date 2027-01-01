import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import {
  click,
  find,
  render,
  settled,
  triggerEvent,
  waitFor,
  waitUntil,
} from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import type ApplicationInstance from '@ember/application/instance';
import type Owner from '@ember/owner';
import type RouterService from '@ember/routing/router-service';
import { AppShell } from '@ember-joinery/ember';
import CaptureRoute from 'worldcoffeetour/templates/studio/capture';
import type StudioCaptureRoute from 'worldcoffeetour/routes/studio/capture';
import CapturePage, {
  type PolishAnswer,
  type PolishRequest,
  type PublishAnswer,
} from '../../../studio/capture-page';
import type { PostResult, StudioPostDetail } from '../../../studio/types';
import type { PostFields } from '../../../server/posts-store';
// The rules that hide the controls of the page when the rail has them.
import '../../../studio/studio.css';
import { fakeDevices } from 'worldcoffeetour/tests/helpers/fake-devices';
import { StudioDictateHarness } from 'worldcoffeetour/tests/harnesses/studio-dictate.harness';
import { dragItem } from 'worldcoffeetour/tests/harnesses/studio-photos.harness';
import { StudioCaptureHarness } from 'worldcoffeetour/tests/harnesses/studio-capture.harness';
import { tapInStrip, touchInStrip } from 'worldcoffeetour/tests/harnesses/rail';

type CaptureController =
  import('worldcoffeetour/controllers/studio/capture').default;
type CaptureModel = Awaited<ReturnType<StudioCaptureRoute['model']>>;

const blob = (name: string) =>
  `https://store.public.blob.vercel-storage.com/posts/p/${name}`;

const media = (
  id: string,
  media_type: string,
  poster_url: string | null = null,
) => ({
  id,
  url: blob(`${id}.${media_type.split('/')[1]}`),
  caption: null,
  width: 10,
  height: 10,
  media_type,
  poster_url,
});

/** A draft with one photo: the Talk step is open. `bare()` has no photo. */
const post = (over: Partial<StudioPostDetail> = {}): StudioPostDetail => ({
  id: 'p',
  slug: 'capture-202612081000',
  status: 'draft',
  title: 'New capture',
  caption: '',
  story: null,
  rating: '4',
  visited_on: '2026-12-08',
  tasting: null,
  published_at: null,
  publish_at: null,
  publish_error: null,
  cafe: {
    id: 'c1',
    name: 'Pace Coffee',
    city: 'Santiago',
    country: 'Chile',
    pinned: true,
  },
  photos: [media('first', 'image/jpeg')],
  narrations: [
    {
      id: 't0',
      url: blob('voice-0.m4a'),
      media_type: 'audio/mp4',
      duration_seconds: 5,
      transcript: 'A good cup.',
      status: 'transcribed',
    },
  ],
  instagram: { children: [], container: null, media: null, permalink: null },
  created_by: null,
  source: 'studio',
  can: { update: true, publish: true, delete: true },
  needs: ['title', 'rating'],
  ...over,
});

/** A post with one transcribed take: the polish needs a transcript. */
const spoken = () =>
  post({
    narrations: [
      {
        id: 't1',
        url: blob('voice-1.m4a'),
        media_type: 'audio/mp4',
        duration_seconds: 72,
        transcript: 'Um, so this place is right on the corner',
        status: 'transcribed',
      },
    ],
  });

const polished: PolishAnswer = {
  ok: true,
  caption: 'This place is right on the corner @pacecoffeecl #worldcoffeetour',
  story: 'The pour over was on point.',
  edits: [
    {
      kind: 'speech',
      before: 'Um, so this place',
      after: 'This place',
      reason: 'filler',
      revertible: true,
    },
    {
      kind: 'handle',
      before: 'Pace Coffee',
      after: '@pacecoffeecl',
      reason: 'the handle of the cafe',
      revertible: true,
    },
  ],
  checks: [
    { rule: 'tag', ok: true, detail: '1 #worldcoffeetour (one is right)' },
    {
      rule: 'length',
      ok: true,
      detail: '64 / 2200 characters (your median is 106)',
    },
  ],
  tone: { sounds_like_joe: false, notes: ['"right on the corner" is plain.'] },
};

const fail = () =>
  Promise.resolve<PostResult>({ ok: false, message: 'Not in this test.' });
const none = () => Promise.resolve([]);

/** The room that the shell leaves for the larger island of the phone, as the shell has it. */
const islandRoom = () =>
  document
    .querySelector<HTMLElement>('[data-jn-app-shell]')
    ?.style.getPropertyValue('--jn-shell-island');

const dragSlide = (from: number, to: number) =>
  dragItem(`Drag slide ${from}`, to);

module('Integration | Studio | capture page', function (hooks) {
  setupRenderingTest(hooks);
  let restore: () => Promise<void>;
  hooks.beforeEach(function () {
    restore = fakeDevices();
  });
  hooks.afterEach(async function () {
    await restore();
  });

  test('the strip names each item, and marks what stays on the site only', async function () {
    const p = post({
      photos: [
        media('a', 'image/jpeg'),
        media('b', 'video/webm'),
        media('c', 'video/mp4', blob('c-poster.jpg')),
        media('d', 'image/png'),
      ],
    });
    const noPolish = () =>
      Promise.resolve<PolishAnswer>({ ok: false, message: 'no' });
    const noPublish = () =>
      Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onPolish={{noPolish}}
          @onSave={{fail}}
          @onPublish={{noPublish}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.stack.should.equal('4 shots');
    await page.openShots();
    await page.items.should.deep.equal([
      'Photo 1',
      'Clip 2, site only',
      'Clip 3',
      'Photo 4, site only',
    ]);
  });

  test('with the step `tell` (the Interview of a post), the capture opens at Talk', async function () {
    const p = post({
      photos: [
        media('a', 'image/jpeg'),
        media('b', 'video/webm'),
        media('c', 'video/mp4', blob('c-poster.jpg')),
        media('d', 'image/png'),
      ],
    });
    const noPolish = () =>
      Promise.resolve<PolishAnswer>({ ok: false, message: 'no' });
    const noPublish = () =>
      Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @step="tell"
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onPolish={{noPolish}}
          @onSave={{fail}}
          @onPublish={{noPublish}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.currentStep.should.equal('Rate and tell');
  });

  test('a take shows its state, and a failed take can be transcribed again', async function (assert) {
    const asked: string[] = [];
    const p = post({
      narrations: [
        {
          id: 't1',
          url: blob('voice-1.m4a'),
          media_type: 'audio/mp4',
          duration_seconds: 72,
          transcript: 'Um, so this place',
          status: 'transcribed',
        },
        {
          id: 't2',
          url: blob('voice-2.m4a'),
          media_type: 'audio/mp4',
          duration_seconds: null,
          transcript: null,
          status: 'failed',
        },
      ],
    });
    const transcribe = (id: string) => {
      asked.push(id);
      return Promise.resolve<PostResult>({ ok: true, post: p });
    };
    const noPolish = () =>
      Promise.resolve<PolishAnswer>({ ok: false, message: 'no' });
    const noPublish = () =>
      Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{transcribe}}
          @onPolish={{noPolish}}
          @onSave={{fail}}
          @onPublish={{noPublish}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.step('Rate and tell');
    await page.takes.should.deep.equal([
      'Take 1 · 1:12 · Transcribed Took out um ×1 Put back',
      'Take 2 · Failed Transcribe',
    ]);
    await page.transcribe(2);
    await settled();
    assert.deepEqual(asked, ['t2']);
  });

  test('what a take said shows in an edit box, and a correction is saved', async function (assert) {
    const saved: [string, string][] = [];
    const p = spoken();
    const correct = (id: string, text: string) => {
      saved.push([id, text]);
      return Promise.resolve<PostResult>({ ok: true, post: p });
    };
    const noPolish = () =>
      Promise.resolve<PolishAnswer>({ ok: false, message: 'no' });
    const noPublish = () =>
      Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onTranscript={{correct}}
          @onPolish={{noPolish}}
          @onSave={{fail}}
          @onPublish={{noPublish}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.step('Rate and tell');
    assert.strictEqual(
      await page.transcript(1),
      'So this place is right on the corner',
    );
    assert.strictEqual(await page.fillerNote(1), 'Took out um ×1');
    await page.editTranscript(1, 'This place is on the corner');
    await settled();
    assert.deepEqual(saved, [['t1', 'This place is on the corner']]);
  });

  test('Put back shows a take as it was said', async function (assert) {
    const p = spoken();
    const noPolish = () =>
      Promise.resolve<PolishAnswer>({ ok: false, message: 'no' });
    const noPublish = () =>
      Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onPolish={{noPolish}}
          @onSave={{fail}}
          @onPublish={{noPublish}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.step('Rate and tell');
    await page.phase.should.equal('Talk');
    await page.putBack(1);
    assert.strictEqual(
      await page.transcript(1),
      'Um, so this place is right on the corner',
    );
    assert.strictEqual(await page.fillerNote(1), '');
  });

  test('a direction makes a new version from the last one; Back goes to the one before', async function (assert) {
    const p = spoken();
    const asked: PolishRequest[] = [];
    const lively: PolishAnswer = polished.ok
      ? { ...polished, caption: 'Corner spot, and a pour over right on point!' }
      : polished;
    const polish = (input: PolishRequest) => {
      asked.push(input);
      return Promise.resolve(asked.length === 1 ? polished : lively);
    };
    const noPublish = () =>
      Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onPolish={{polish}}
          @onSave={{fail}}
          @onPublish={{noPublish}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.step('Rate and tell');
    await page.polish();
    await settled();
    await page.giveDirection();
    await page.phase.should.equal('Direct');
    await page.direct('More lively');
    await settled();
    assert.deepEqual(asked[1], {
      transcript: 'So this place is right on the corner',
      direction: 'More lively',
      previous: {
        caption: polished.ok ? polished.caption : '',
        story: polished.ok ? polished.story : '',
      },
    });
    await page.direction.should.equal('“More lively”');
    assert.strictEqual(
      await page.value('Caption'),
      'Corner spot, and a pour over right on point!',
    );
    await page.backVersion();
    assert.strictEqual(
      await page.value('Caption'),
      polished.ok ? polished.caption : '',
    );
  });

  test('a spoken direction is turned into text, then polished', async function (assert) {
    const p = spoken();
    const asked: PolishRequest[] = [];
    const polish = (input: PolishRequest) => {
      asked.push(input);
      return Promise.resolve(polished);
    };
    const direct = (take: Blob) =>
      Promise.resolve(
        take.type.startsWith('audio/')
          ? { ok: true as const, text: 'Make it shorter' }
          : { ok: false as const, message: 'no audio' },
      );
    const noPublish = () =>
      Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onDirect={{direct}}
          @onPolish={{polish}}
          @onSave={{fail}}
          @onPublish={{noPublish}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.step('Rate and tell');
    await page.polish();
    await settled();
    await page.giveDirection();
    await page.talk();
    await waitFor('[data-testid="capture-talking"]', { timeout: 3000 });
    await page.stopTalking();
    await waitUntil(() => asked.length === 2, { timeout: 5000 });
    await settled();
    assert.strictEqual(asked[1]!.direction, 'Make it shorter');
  });

  test('in Write it yourself, a spoken take goes to the end of the story', async function (assert) {
    const p = spoken();
    const direct = () =>
      Promise.resolve({ ok: true as const, text: 'The crema was thick.' });
    const polish = () => Promise.resolve(polished);
    const noPublish = () =>
      Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onDirect={{direct}}
          @onPolish={{polish}}
          @onSave={{fail}}
          @onPublish={{noPublish}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.step('Rate and tell');
    await page.writeIt();
    const before = await page.story();
    const fields = new StudioDictateHarness(ember());
    await fields.tap('Story');
    await fields.status.should.contain('Listening');
    await fields.tap('Story');
    await waitUntil(async () => (await page.story()) !== before, {
      timeout: 5000,
    });
    assert.strictEqual(
      await page.story(),
      [before, 'The crema was thick.'].filter(Boolean).join(' '),
    );
  });

  test('a removed shot can come back with Undo; else it is deleted', async function (assert) {
    const removed: string[] = [];
    const p = post({
      photos: [media('a', 'image/jpeg'), media('b', 'video/webm')],
    });
    const remove = (id: string) => {
      removed.push(id);
      return Promise.resolve<PostResult>({
        ok: true,
        post: { ...p, photos: p.photos.filter((m) => m.id !== id) },
      });
    };
    const noPolish = () =>
      Promise.resolve<PolishAnswer>({ ok: false, message: 'no' });
    const noPublish = () =>
      Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onRemoveMedia={{remove}}
          @undoMs={{60}}
          @onPolish={{noPolish}}
          @onSave={{fail}}
          @onPublish={{noPublish}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.openShots();
    await page.removeShot('photo 1');
    await page.items.should.deep.equal(['Clip 1, site only']);
    await page.undo();
    await page.items.should.deep.equal(['Photo 1', 'Clip 2, site only']);
    await page.removeShot('clip 2');
    await waitUntil(() => removed.length === 1, { timeout: 2000 });
    await settled();
    assert.deepEqual(removed, ['b']);
    await page.items.should.deep.equal(['Photo 1']);
  });

  test('the polish says that it works, then shows the caption and the story to edit', async function (assert) {
    const p = spoken();
    let answer: (a: PolishAnswer) => void = () => {};
    const asked: unknown[] = [];
    const polish = (input: unknown) => {
      asked.push(input);
      return new Promise<PolishAnswer>((resolve) => (answer = resolve));
    };
    const noPublish = () =>
      Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onPolish={{polish}}
          @onSave={{fail}}
          @onPublish={{noPublish}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.step('Rate and tell');
    await page.polish();
    await page.polishLabel.should.equal('Polishing…');
    await page.note.should.contain('Polishing in your voice');
    await page.polishProgress.should.contain('Writing the caption and story');
    assert.deepEqual(asked, [
      { transcript: 'So this place is right on the corner' },
    ]);
    answer(polished);
    await settled();
    await page.phase.should.equal('Suggest');
    assert.strictEqual(
      await page.value('Caption'),
      polished.ok ? polished.caption : '',
    );
    assert.strictEqual(
      await page.value('Story'),
      polished.ok ? polished.story : '',
    );
  });

  test('the polish lists each edit; a rejected edit puts the spoken words back', async function (assert) {
    const p = spoken();
    const polish = () => Promise.resolve(polished);
    const noPublish = () =>
      Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onPolish={{polish}}
          @onSave={{fail}}
          @onPublish={{noPublish}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.step('Rate and tell');
    await page.polish();
    await settled();
    await page.edits.should.deep.equal([
      'Um, so this place → This place Undo',
      'Pace Coffee → @pacecoffeecl Undo',
    ]);
    await page.notes.should.deep.equal(['"right on the corner" is plain.']);
    await page.reject(2);
    await settled();
    await page.step('Post');
    assert.strictEqual(
      await page.value('Caption'),
      'This place is right on the corner Pace Coffee #worldcoffeetour',
    );
  });

  test('"Save draft" saves the caption, the story, the rating and a title from the cafe', async function (assert) {
    const saved: Partial<PostFields>[] = [];
    // With no right to publish, the Post step starts no countdown.
    const p = {
      ...spoken(),
      rating: null,
      can: { update: true, publish: false, delete: true },
    };
    const save = (fields: Partial<PostFields>) => {
      saved.push(fields);
      return Promise.resolve<PostResult>({
        ok: true,
        post: { ...p, ...fields, needs: [] },
      });
    };
    const polish = () => Promise.resolve(polished);
    const noPublish = () =>
      Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onPolish={{polish}}
          @onSave={{save}}
          @onPublish={{noPublish}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.step('Rate and tell');
    await page.rate('5 cups');
    await settled();
    await page.polish();
    await settled();
    await page.step('Post');
    await page.saveText();
    await settled();
    assert.deepEqual(saved, [
      { rating: '5' },
      {
        title: 'Pace Coffee',
        slug: '2026-12-08-pace-coffee',
        caption: polished.ok ? polished.caption : '',
        story: polished.ok ? polished.story : '',
      },
    ]);
  });

  test('Publish waits for Instagram, then shows the post on both', async function (assert) {
    const p = post({
      caption: 'On point #worldcoffeetour',
      rating: '5',
      title: 'Pace Coffee',
      needs: [],
      photos: [media('a', 'image/jpeg'), media('b', 'image/jpeg')],
    });
    const saved = () => Promise.resolve<PostResult>({ ok: true, post: p });
    let calls = 0;
    const publish = () => {
      calls++;
      return Promise.resolve<PublishAnswer>(
        calls < 3
          ? { ok: true, working: true }
          : {
              ok: true,
              post: {
                ...p,
                status: 'published',
                instagram: {
                  children: [],
                  container: 'c',
                  media: 'm',
                  permalink: 'https://www.instagram.com/p/abc/',
                },
              },
            },
      );
    };
    const noPolish = () =>
      Promise.resolve<PolishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onPolish={{noPolish}}
          @onSave={{saved}}
          @onPublish={{publish}}
          @pollMs={{0}}
          @countdown={{0}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.step('Post');
    await settled();
    assert.strictEqual(calls, 3);
    await page.status.should.equal(
      'Posted to Instagram and to worldcoffeetour.com.',
    );
    await page.permalink.should.equal('https://www.instagram.com/p/abc/');
  });

  test('Publish waits until the post has what the site needs', async function () {
    const p = post({
      needs: ['rating'],
      caption: 'Good #worldcoffeetour',
      photos: [media('a', 'image/jpeg')],
    });
    const noPolish = () =>
      Promise.resolve<PolishAnswer>({ ok: false, message: 'no' });
    const noPublish = () =>
      Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onPolish={{noPolish}}
          @onSave={{fail}}
          @onPublish={{noPublish}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.step('Post');
    await page.canPublish.should.equal(false);
    await page.status.should.equal('Before you publish, add a rating.');
  });

  test('a user without the publish right cannot publish or post later', async function () {
    const p = post({
      caption: 'Good #worldcoffeetour',
      rating: '5',
      needs: [],
      photos: [media('a', 'image/jpeg')],
      can: { update: true, publish: false, delete: true },
    });
    const noPolish = () =>
      Promise.resolve<PolishAnswer>({ ok: false, message: 'no' });
    const noPublish = () =>
      Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onPolish={{noPolish}}
          @onSave={{fail}}
          @onPublish={{noPublish}}
          @onSchedule={{fail}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.step('Post');
    await page.canPublish.should.equal(false);
    await page.status.should.equal(
      'Only the author of this post or an owner can publish it.',
    );
  });

  test('Publish saves the typed caption and the rating first, then publishes', async function (assert) {
    const steps: string[] = [];
    let current = post({
      title: 'Pace Coffee',
      rating: null,
      needs: ['rating'],
      photos: [media('a', 'image/jpeg')],
    });
    const save = (fields: Partial<PostFields>) => {
      steps.push(`save ${Object.keys(fields).sort().join(',')}`);
      current = {
        ...current,
        ...fields,
        needs: fields.rating ? [] : current.needs,
      };
      return Promise.resolve<PostResult>({ ok: true, post: current });
    };
    const publish = () => {
      steps.push('publish');
      return Promise.resolve<PublishAnswer>({
        ok: true,
        post: { ...current, status: 'published' },
      });
    };
    const noPolish = () =>
      Promise.resolve<PolishAnswer>({ ok: false, message: 'no' });
    const p = current;
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onPolish={{noPolish}}
          @onSave={{save}}
          @onPublish={{publish}}
          @pollMs={{0}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.step('Rate and tell');
    await page.rate('4 cups');
    await settled();
    await page.writeIt();
    await page.typeCaption('Good spro #worldcoffeetour');
    await settled();
    await page.step('Post');
    // The post is ready, so the countdown starts: stop it, and publish by hand.
    await page.wait();
    await page.canPublish.should.equal(true);
    await page.publish();
    await settled();
    assert.deepEqual(steps, [
      'save rating',
      'save caption,slug,story',
      'publish',
    ]);
  });
  test('the Post step has one group: Publish, Post later, Save draft and Delete', async function (assert) {
    let deleted = 0;
    const remove = () => {
      deleted += 1;
      return Promise.resolve({ ok: true as const });
    };
    const p = { ...spoken(), caption: 'On point' };
    const noPolish = () =>
      Promise.resolve<PolishAnswer>({ ok: false, message: 'no' });
    const noPublish = () =>
      Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onPolish={{noPolish}}
          @onSave={{fail}}
          @onPublish={{noPublish}}
          @onSchedule={{fail}}
          @onDelete={{remove}}
          @countdown={{0}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.step('Post');
    await page.postActions.should.deep.equal([
      'Publish to Instagram and the site',
      'Post later',
      'Save draft',
      'Delete',
    ]);
    await page.deletePost();
    await settled();
    assert.strictEqual(deleted, 1);
  });

  test('the steps: Shoot, then Rate and tell, then Post', async function () {
    const p = post({ caption: 'On point' });
    const noPolish = () =>
      Promise.resolve<PolishAnswer>({ ok: false, message: 'no' });
    const noPublish = () =>
      Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onPolish={{noPolish}}
          @onSave={{fail}}
          @onPublish={{noPublish}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.currentStep.should.equal('Shoot');
    await page.next();
    await page.currentStep.should.equal('Rate and tell');
    await page.step('Post');
    await page.currentStep.should.equal('Post');
  });

  test('Post adds #worldcoffeetour to a caption that has none', async function (assert) {
    const saved: Partial<PostFields>[] = [];
    const p = post({
      caption: 'On point',
      rating: '4',
      title: 'Pace Coffee',
      needs: [],
      photos: [media('a', 'image/jpeg')],
    });
    const save = (fields: Partial<PostFields>) => {
      saved.push(fields);
      return Promise.resolve<PostResult>({ ok: true, post: p });
    };
    const publish = () =>
      Promise.resolve<PublishAnswer>({
        ok: true,
        post: { ...p, status: 'published' },
      });
    const noPolish = () =>
      Promise.resolve<PolishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onPolish={{noPolish}}
          @onSave={{save}}
          @onPublish={{publish}}
          @countdown={{0}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.step('Post');
    await settled();
    assert.strictEqual(saved[0]?.caption, 'On point #worldcoffeetour');
  });

  test('the countdown posts on its own; "Wait, let me edit" stops it', async function (assert) {
    let published = 0;
    const p = post({
      caption: 'On point #worldcoffeetour',
      rating: '4',
      title: 'Pace Coffee',
      needs: [],
      photos: [media('a', 'image/jpeg')],
    });
    const publish = () => {
      published++;
      return Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    };
    const noPolish = () =>
      Promise.resolve<PolishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onPolish={{noPolish}}
          @onSave={{fail}}
          @onPublish={{publish}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.step('Post');
    await page.status.should.equal('Posts to Instagram and the site in 5 s.');
    await page.wait();
    await page.status.should.equal(
      'Ready to publish. You cannot undo an Instagram post.',
    );
    await page.canPublish.should.equal(true);
    assert.strictEqual(published, 0);
  });
  test('the camera opens with the step, and a tap on the shutter takes a photo', async function (assert) {
    const sent: string[] = [];
    const p = post();
    const media = (_b: Blob, kind: 'photo' | 'video') => {
      sent.push(kind);
      return Promise.resolve<PostResult>({ ok: true, post: p });
    };
    const noPolish = () =>
      Promise.resolve<PolishAnswer>({ ok: false, message: 'no' });
    const noPublish = () =>
      Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{media}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onPolish={{noPolish}}
          @onSave={{fail}}
          @onPublish={{noPublish}}
        />
      </template>,
    );
    await waitFor('[data-testid="shutter"]:not([disabled])', { timeout: 3000 });
    assert
      .dom('[data-testid="camera-start"]')
      .doesNotExist('no "The camera is off" over the live view');
    const page = new StudioCaptureHarness(ember());
    await page.shoot();
    await waitUntil(() => sent.length > 0, { timeout: 3000 });
    assert.deepEqual(sent, ['photo']);
  });

  /** The camera of the page, live, and what it sent. The camera of the tests has no zoom of its own. */
  async function liveCamera() {
    const sent: string[] = [];
    const p = post();
    const media = (_b: Blob, kind: 'photo' | 'video') => {
      sent.push(kind);
      return Promise.resolve<PostResult>({ ok: true, post: p });
    };
    const noPolish = () =>
      Promise.resolve<PolishAnswer>({ ok: false, message: 'no' });
    const noPublish = () =>
      Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{media}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onPolish={{noPolish}}
          @onSave={{fail}}
          @onPublish={{noPublish}}
        />
      </template>,
    );
    await waitFor('[data-testid="shutter"]:not([disabled])', { timeout: 3000 });
    return { sent, page: new StudioCaptureHarness(ember()) };
  }

  /** Replaces a property of an object for one test. Gives the undo. */
  function stub(target: object, name: string, value: unknown) {
    const before = Object.getOwnPropertyDescriptor(target, name);
    Object.defineProperty(target, name, { configurable: true, value });
    return () => {
      if (before) Object.defineProperty(target, name, before);
      else Reflect.deleteProperty(target, name);
    };
  }

  test('a photo gives one short vibration, and a drag gives none', async function (assert) {
    const buzzed: unknown[] = [];
    const undo = stub(navigator, 'vibrate', (ms: unknown) => buzzed.push(ms));
    try {
      const { sent } = await liveCamera();
      assert
        .dom('[data-testid="shutter-tick"]')
        .doesNotExist('no switch where the browser can vibrate');
      const shutter = find('[data-testid="shutter"]')!;
      void triggerEvent(shutter, 'pointerdown', {
        pointerId: 1,
        clientY: 500,
      });
      void triggerEvent(shutter, 'pointermove', {
        pointerId: 1,
        clientY: 370,
      });
      await triggerEvent(shutter, 'pointerup', { pointerId: 1, clientY: 370 });
      assert.deepEqual(buzzed, []);
      void triggerEvent(shutter, 'pointerdown', {
        pointerId: 1,
        clientY: 500,
      });
      await triggerEvent(shutter, 'pointerup', { pointerId: 1, clientY: 500 });
      await waitUntil(() => sent.length > 0, { timeout: 3000 });
      assert.deepEqual(buzzed, [15]);
    } finally {
      undo();
    }
  });

  test('on an iPhone the finger taps a native switch over the shutter: one photo, and one toggle', async function (assert) {
    // Chrome has `vibrate` on the prototype of the navigator, and no switch.
    const proto = Object.getPrototypeOf(navigator) as object;
    const vibrate = Object.getOwnPropertyDescriptor(proto, 'vibrate');
    Reflect.deleteProperty(proto, 'vibrate');
    const undo = stub(HTMLInputElement.prototype, 'switch', false);
    try {
      const { sent } = await liveCamera();
      const label = find('[data-testid="shutter-tick"]')!;
      const shutter = find('[data-testid="shutter"]')!;
      const box = shutter.getBoundingClientRect();
      assert.strictEqual(
        document
          .elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
          ?.closest('label'),
        label,
        'the label is what the finger touches',
      );
      void triggerEvent(label, 'pointerdown', { pointerId: 1, clientY: 500 });
      await triggerEvent(label, 'pointerup', { pointerId: 1, clientY: 500 });
      await click(label);
      await waitUntil(() => sent.length > 0, { timeout: 3000 });
      assert.deepEqual(sent, ['photo'], 'one photo');
      assert.true(label.querySelector('input')!.checked, 'the switch toggles');
    } finally {
      undo();
      if (vibrate) Object.defineProperty(proto, 'vibrate', vibrate);
    }
  });

  test('a drag on the shutter zooms and takes no photo; the wheel shows the zoom', async function (assert) {
    const { sent, page } = await liveCamera();
    assert.deepEqual(await page.zoomStops(), ['1×', '2×']);
    assert.strictEqual(await page.zoomStop(), '1×');
    const shutter = find('[data-testid="shutter"]')!;
    void triggerEvent(shutter, 'pointerdown', { pointerId: 1, clientY: 500 });
    // 10 px of dead zone, then 120 px: the zoom doubles.
    void triggerEvent(shutter, 'pointermove', { pointerId: 1, clientY: 370 });
    await waitFor('[data-testid="zoom-wheel"][data-on]', { timeout: 2000 });
    assert.strictEqual(await page.zoomReadout(), '2×');
    await triggerEvent(shutter, 'pointerup', { pointerId: 1, clientY: 370 });
    assert.strictEqual(await page.zoomStop(), '2×');
    assert.strictEqual(await page.previewScale(), 'scale(2)');
    assert.deepEqual(sent, [], 'a drag is not a photo');
    assert
      .dom('[data-testid="zoom-wheel"]')
      .doesNotHaveAttribute('data-on', 'the wheel goes away');
  });

  test('a zoom button sets the zoom in one tap, and a pinch on the preview changes it', async function (assert) {
    const { page } = await liveCamera();
    await page.zoomTo('2×');
    assert.strictEqual(await page.zoomStop(), '2×');
    const preview = find('[data-testid="viewfinder"]')!;
    // Real pointer events: a pinch needs the id of each finger.
    const finger = (type: string, pointerId: number, clientX: number) =>
      preview.dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerId, clientX }),
      );
    finger('pointerdown', 1, 100);
    finger('pointerdown', 2, 300);
    // The fingers go from 200 px to 100 px: the zoom halves.
    finger('pointermove', 2, 200);
    finger('pointerup', 2, 200);
    finger('pointerup', 1, 100);
    await settled();
    assert.strictEqual(await page.zoomStop(), '1×');
    assert.strictEqual(await page.previewScale(), 'scale(1)');
  });

  test('a hold on the shutter records a clip until the release', async function (assert) {
    const { sent } = await liveCamera();
    const shutter = find('[data-testid="shutter"]')!;
    void triggerEvent(shutter, 'pointerdown', { pointerId: 1, clientY: 500 });
    await waitFor('[data-testid="camera-recording"]', { timeout: 3000 });
    await triggerEvent(shutter, 'pointerup', { pointerId: 1, clientY: 500 });
    await waitUntil(() => sent.length > 0, { timeout: 5000 });
    assert.deepEqual(sent, ['video']);
  });

  test('a voice take is uploaded and transcribed with no other tap, and shows with the fillers out', async function (assert) {
    const steps: string[] = [];
    const take = {
      id: 't9',
      url: blob('voice-9.webm'),
      media_type: 'audio/webm',
      duration_seconds: 2,
      transcript: null,
      status: 'uploaded' as const,
    };
    const p = post();
    const voice = (b: Blob) => {
      steps.push(b.type.startsWith('audio/') ? 'voice' : b.type);
      return Promise.resolve<PostResult>({
        ok: true,
        post: { ...p, narrations: [take] },
      });
    };
    const transcribe = (id: string) => {
      steps.push(`transcribe ${id}`);
      return Promise.resolve<PostResult>({
        ok: true,
        post: {
          ...p,
          narrations: [
            {
              ...take,
              transcript: 'Um, so this place rocks',
              status: 'transcribed',
            },
          ],
        },
      });
    };
    const polish = () => {
      steps.push('polish');
      return Promise.resolve(polished);
    };
    const noPublish = () =>
      Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{voice}}
          @onTranscribe={{transcribe}}
          @onPolish={{polish}}
          @onSave={{fail}}
          @onPublish={{noPublish}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.step('Rate and tell');
    await page.talk();
    await waitFor('[data-testid="capture-talking"]', { timeout: 3000 });
    await page.stopTalking();
    await waitUntil(() => steps.includes('transcribe t9'), { timeout: 5000 });
    await settled();
    assert.deepEqual(steps, ['voice', 'transcribe t9']);
    assert.strictEqual(await page.transcript(1), 'So this place rocks');
    await page.phase.should.equal('Talk');
  });

  test('"Post later" saves the text, sets the time, and can take it off', async function (assert) {
    const calls: string[] = [];
    let current = post({
      caption: 'On point',
      rating: '4',
      title: 'Pace Coffee',
      needs: [],
      photos: [media('a', 'image/jpeg')],
    });
    const save = (fields: Partial<PostFields>) => {
      calls.push(`save ${fields.caption ?? ''}`);
      current = { ...current, ...fields };
      return Promise.resolve<PostResult>({ ok: true, post: current });
    };
    const schedule = (at: string | null) => {
      calls.push(`schedule ${at === null ? 'off' : 'at'}`);
      current = { ...current, publish_at: at };
      return Promise.resolve<PostResult>({ ok: true, post: current });
    };
    let published = 0;
    const publish = () => {
      published++;
      return Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    };
    const noPolish = () =>
      Promise.resolve<PolishAnswer>({ ok: false, message: 'no' });
    const p = current;
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onPolish={{noPolish}}
          @onSave={{save}}
          @onPublish={{publish}}
          @onSchedule={{schedule}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.step('Post');
    await page.postLater('2030-06-01T09:00');
    await settled();
    assert.deepEqual(calls, ['save On point #worldcoffeetour', 'schedule at']);
    assert.strictEqual(
      current.publish_at,
      new Date('2030-06-01T09:00').toISOString(),
    );
    assert.strictEqual(published, 0, 'no post now');
    await page.status.should.match(/^Goes out within 15 minutes of /);
    await page.cancelLater();
    await settled();
    assert.strictEqual(current.publish_at, null);
  });

  test('a drag of a slide in the Post step changes the order of the photos; a refused order goes back', async function (assert) {
    const p = post({
      caption: 'On point',
      rating: '4',
      title: 'Pace Coffee',
      needs: [],
      photos: [
        media('a', 'image/jpeg'),
        media('b', 'video/webm'),
        media('c', 'image/jpeg'),
        media('d', 'image/jpeg'),
      ],
    });
    const orders: string[][] = [];
    const refuse = { now: false };
    const order = (ids: string[]) => {
      orders.push(ids);
      return Promise.resolve<PostResult>(
        refuse.now
          ? { ok: false, message: 'A publish to Instagram is under way.' }
          : {
              ok: true,
              post: {
                ...p,
                photos: ids.map((id) => p.photos.find((m) => m.id === id)!),
              },
            },
      );
    };
    const noPolish = () =>
      Promise.resolve<PolishAnswer>({ ok: false, message: 'no' });
    const noPublish = () =>
      Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onOrder={{order}}
          @onPolish={{noPolish}}
          @onSave={{fail}}
          @onPublish={{noPublish}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.step('Post');
    await page.wait();
    await page.slides.should.deep.equal(['a.jpeg', 'c.jpeg', 'd.jpeg']);
    // Slide 3 is photo `d`. It goes to the place of slide 1, and the clip (site only) stays.
    await dragSlide(3, 1);
    assert.deepEqual(orders, [['d', 'a', 'b', 'c']]);
    await page.slides.should.deep.equal(['d.jpeg', 'a.jpeg', 'c.jpeg']);
    await page.slideSaid.should.equal('Slide 3 moved to 1.');
    refuse.now = true;
    await dragSlide(1, 2);
    await page.slides.should.deep.equal(['d.jpeg', 'a.jpeg', 'c.jpeg']);
    await page.errorToast.should.contain('under way');
  });

  test('the Post step shows the post as Instagram will show it', async function (assert) {
    const p = post({
      caption: 'On point',
      rating: '4',
      title: 'Pace Coffee',
      needs: [],
      photos: [
        media('a', 'image/jpeg'),
        media('b', 'video/webm'),
        media('c', 'image/png'),
      ],
    });
    const noPolish = () =>
      Promise.resolve<PolishAnswer>({ ok: false, message: 'no' });
    const noPublish = () =>
      Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{fail}}
          @onTranscribe={{fail}}
          @onPolish={{noPolish}}
          @onSave={{fail}}
          @onPublish={{noPublish}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.step('Post');
    await page.wait();
    assert.deepEqual(await page.igPreview(), {
      where: 'joegaudet Pace Coffee, Santiago',
      slides: 1,
      caption: 'joegaudet On point #worldcoffeetour',
    });
    await page.typeCaption('Good spro');
    assert.strictEqual(
      (await page.igPreview()).caption,
      'joegaudet Good spro #worldcoffeetour',
    );
  });

  // The capture in the shell of the studio, as the route renders it (a modal of the shell).
  const DUO = {
    installed: true,
    outerWidth: 466,
    outerHeight: 678,
    innerWidth: 382,
    innerHeight: 678,
    screenWidth: 466,
    screenHeight: 678,
    angle: 0,
    finePointer: false,
  };
  /** A post that has all that a publish needs. */
  const ready = () =>
    post({
      caption: 'A good cup',
      rating: '4',
      needs: [],
      photos: [media('m1', 'image/jpeg')],
    });

  /** Renders the capture route template in an app shell, and gives what the page did. */
  async function renderInShell(owner: Owner, p: StudioPostDetail) {
    const did = {
      media: [] as string[],
      voice: 0,
      publish: 0,
      went: [] as string[],
    };
    const router = owner.lookup('service:router');
    router.transitionTo = ((route: string) =>
      did.went.push(route)) as unknown as RouterService['transitionTo'];
    const model = {
      post: p,
      ui: { CapturePage },
      searchCafes: none,
      setCafe: fail,
      newCafe: fail,
      media: (_b: Blob, kind: string) => {
        did.media.push(kind);
        return Promise.resolve<PostResult>({ ok: true, post: p });
      },
      voice: () => {
        did.voice++;
        return Promise.resolve<PostResult>({ ok: true, post: p });
      },
      transcribe: fail,
      correct: fail,
      polish: () => Promise.resolve<PolishAnswer>({ ok: false, message: 'no' }),
      save: () => Promise.resolve<PostResult>({ ok: true, post: p }),
      publish: () => {
        did.publish++;
        return Promise.resolve<PublishAnswer>({ ok: true, post: p });
      },
    } as unknown as CaptureModel;
    const controller = {
      capture: owner.lookup('service:studio-capture'),
    } as CaptureController;
    await render(
      <template>
        <AppShell class="studio" as |shell|>
          <shell.Main />
          <CaptureRoute @model={{model}} @controller={{controller}} />
        </AppShell>
      </template>,
    );
    return did;
  }

  module('in the rail of the closed Duo', function (hooks) {
    hooks.beforeEach(function () {
      (this.owner as ApplicationInstance).setupRouter();
      globalThis.JOINERY_DEVICE_POSTURE = DUO;
    });
    hooks.afterEach(function () {
      globalThis.JOINERY_DEVICE_POSTURE = undefined;
    });
    // The first one: the strip has a mirror, which is a copy of the capture that is inert.
    const capture = () => new StudioCaptureHarness(ember()).first();

    test('the Shoot step has Back, the shutter, "Choose files" and the tabs of the steps', async function (assert) {
      const did = await renderInShell(this.owner, post());
      const page = capture();
      assert.deepEqual(await page.rail(), [
        'Back',
        'Take photo',
        'Choose files',
        'Shoot',
        'Talk',
        'Post',
      ]);
      assert.strictEqual(await page.railStep(), 'Shoot');
      assert.false(await page.shutterShows(), 'one shutter: that of the rail');
      // The camera makes the island of the phone larger: the rail leaves room for it.
      assert.strictEqual(islandRoom(), '52px', 'room for the island');
      // The camera is live.
      await waitFor('[data-testid="shutter"]:not([disabled])', {
        timeout: 3000,
      });
      await page.pressRail('Take photo');
      await waitUntil(() => did.media.length > 0, { timeout: 3000 });
      assert.deepEqual(did.media, ['photo'], 'the shutter takes a photo');
      assert.true(await page.railChoosesFiles(), 'the file input opens');
    });

    test('a hold on the shutter of the rail records a clip, and a drag on it zooms', async function (assert) {
      const did = await renderInShell(this.owner, post());
      const page = capture();
      await waitFor('[data-testid="shutter"]:not([disabled])', {
        timeout: 3000,
      });
      // The touches are in the system strip: the phone gives them to the document.
      touchInStrip('Take photo', 'pointerdown');
      touchInStrip('Take photo', 'pointermove', -130);
      await waitFor('[data-testid="zoom-wheel"][data-on]', { timeout: 2000 });
      touchInStrip('Take photo', 'pointerup', -130);
      await settled();
      assert.strictEqual(await page.zoomStop(), '2×');
      assert.deepEqual(did.media, [], 'a drag is not a photo');
      touchInStrip('Take photo', 'pointerdown');
      await waitFor('[data-testid="camera-recording"]', { timeout: 3000 });
      touchInStrip('Take photo', 'pointerup');
      await waitUntil(() => did.media.length > 0, { timeout: 5000 });
      assert.deepEqual(did.media, ['video']);
    });

    test('Back closes the capture: it goes to the posts', async function (assert) {
      const did = await renderInShell(this.owner, post());
      const page = capture();
      await page.pressRail('Back');
      assert.deepEqual(did.went, ['studio.index']);
    });

    test('the Talk step keeps the red ball of the page: the rail has no microphone', async function (assert) {
      const did = await renderInShell(this.owner, post());
      const page = capture();
      await page.railTab('Talk');
      await page.currentStep.should.equal('Rate and tell');
      assert.deepEqual(await page.rail(), ['Back', 'Shoot', 'Talk', 'Post']);
      assert.strictEqual(await page.railStep(), 'Talk');
      assert.strictEqual(islandRoom(), '52px', 'the microphone is open too');
      assert.true(await page.micShows(), 'the ball of the page');
      await page.talk();
      await waitFor('[data-testid="capture-talking"]', { timeout: 3000 });
      assert.true(await page.micThrobs(), 'the ball throbs while it records');
      await page.stopTalking();
      await waitUntil(() => did.voice > 0, { timeout: 5000 });
      await settled();
      assert.strictEqual(did.voice, 1, 'the take is uploaded');
    });

    test('a tap in the strip, as the phone sends it, goes through the steps and keeps the rail', async function (assert) {
      await renderInShell(this.owner, post({ caption: 'On point' }));
      const page = capture();
      await tapInStrip('Talk');
      await page.currentStep.should.equal('Rate and tell');
      assert.deepEqual(await page.rail(), ['Back', 'Shoot', 'Talk', 'Post']);
      assert.strictEqual(await page.railStep(), 'Talk');
      await tapInStrip('Post');
      assert.strictEqual(await page.railStep(), 'Post');
      await tapInStrip('Shoot');
      assert.strictEqual(await page.railStep(), 'Shoot');
      assert.strictEqual((await page.rail())[1], 'Take photo');
    });

    test('a locked step does not open: its tab is dim, and the page says what the step needs', async function (assert) {
      await renderInShell(
        this.owner,
        post({ photos: [], rating: null, narrations: [] }),
      );
      const page = capture();
      assert.deepEqual(await page.lockedTabs(), ['Talk', 'Post']);
      await page.railTab('Talk');
      await page.currentStep.should.equal('Shoot');
      assert.strictEqual(
        await page.lockNote(),
        'Take a photo or a clip first.',
      );
      await page.railTab('Post');
      await page.currentStep.should.equal('Shoot');
      assert.strictEqual(
        await page.lockNote(),
        'To post, add a photo or a clip, a rating, a voice take and a caption.',
      );
    });

    test('with a photo, a rating and a take, only the caption locks Post', async function (assert) {
      await renderInShell(this.owner, post());
      const page = capture();
      assert.deepEqual(await page.lockedTabs(), ['Post']);
      await page.railTab('Talk');
      await page.railTab('Post');
      await page.currentStep.should.equal('Rate and tell');
      assert.strictEqual(await page.lockNote(), 'To post, add a caption.');
    });

    /** True when the toast of a locked step goes away in the time given. */
    async function lockNoteGoes(
      page: { lockNoteShows(): Promise<boolean> },
      ms: number,
    ): Promise<boolean> {
      for (const end = Date.now() + ms; Date.now() < end;) {
        if (!(await page.lockNoteShows())) return true;
        await new Promise((r) => setTimeout(r, 100));
      }
      return false;
    }

    test('the note of a locked step is a toast: its close button closes it, and a step change closes it', async function (assert) {
      await renderInShell(this.owner, post());
      const page = capture();
      await page.railTab('Talk');
      await page.railTab('Post');
      assert.true(await page.lockNoteShows());
      await page.closeToast();
      assert.true(await lockNoteGoes(page, 1500), 'the close button closes it');
      await page.railTab('Post');
      assert.true(await page.lockNoteShows());
      await page.railTab('Shoot');
      assert.true(await lockNoteGoes(page, 1500), 'a step change closes it');
    });

    test('the note of a locked step goes away after 4 seconds', async function (assert) {
      await renderInShell(this.owner, post());
      const page = capture();
      await page.railTab('Talk');
      await page.railTab('Post');
      assert.false(await lockNoteGoes(page, 2500), 'it stays at first');
      assert.true(await lockNoteGoes(page, 3000), 'then it goes');
    });

    test('an error is a toast, and the line in the step stays', async function (assert) {
      await renderInShell(this.owner, post());
      const page = capture();
      await page.railTab('Talk');
      await page.suggest();
      assert.strictEqual(await page.errorToast(), 'no');
      assert.strictEqual(await page.note(), 'no');
    });

    test('a step with no camera and no microphone leaves no room for the island', async function (assert) {
      await renderInShell(this.owner, post({ caption: 'On point' }));
      const page = capture();
      await page.railTab('Post');
      await settled();
      assert.strictEqual(islandRoom(), '0px');
    });

    test('the Post step has Publish, which publishes', async function (assert) {
      const did = await renderInShell(this.owner, ready());
      const page = capture();
      await page.railTab('Post');
      await page.currentStep.should.equal('Post');
      assert.deepEqual(await page.rail(), [
        'Back',
        'Publish to Instagram and the site',
        'Shoot',
        'Talk',
        'Post',
      ]);
      assert.strictEqual(await page.railStep(), 'Post');
      await page.pressRail('Publish to Instagram and the site');
      assert.strictEqual(did.publish, 1);
    });

    test('Publish is disabled while the post cannot be published', async function (assert) {
      await renderInShell(this.owner, post({ caption: 'On point' }));
      const page = capture();
      await page.railTab('Post');
      assert.false(await page.railCan('Publish to Instagram and the site'));
    });

    test('a tab of the rail goes back to a step before', async function () {
      await renderInShell(this.owner, post({ caption: 'On point' }));
      const page = capture();
      await page.railTab('Post');
      await page.railTab('Shoot');
      await page.currentStep.should.equal('Shoot');
    });
  });

  test('on a desktop the capture has no rail: its own controls do the work', async function (assert) {
    (this.owner as ApplicationInstance).setupRouter();
    const did = await renderInShell(this.owner, post());
    const page = new StudioCaptureHarness(ember());
    assert.deepEqual(await page.rail(), []);
    assert.true(await page.shutterShows());
    await waitFor('[data-testid="shutter"]:not([disabled])', { timeout: 3000 });
    await page.shoot();
    await waitUntil(() => did.media.length > 0, { timeout: 3000 });
    assert.deepEqual(did.media, ['photo']);
    await page.next();
    await page.currentStep.should.equal('Rate and tell');
  });
});
