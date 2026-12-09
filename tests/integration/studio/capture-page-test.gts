import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render, settled } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import CapturePage, {
  type PolishAnswer,
  type PublishAnswer,
} from '../../../studio/capture-page';
import type { PostResult, StudioPostDetail } from '../../../studio/types';
import type { PostFields } from '../../../server/posts-store';
import { StudioCaptureHarness } from 'worldcoffeetour/tests/harnesses/studio-capture.harness';

const blob = (name: string) =>
  `https://store.public.blob.vercel-storage.com/posts/p/${name}`;

const post = (over: Partial<StudioPostDetail> = {}): StudioPostDetail => ({
  id: 'p',
  slug: 'capture-202612081000',
  status: 'draft',
  title: 'New capture',
  caption: '',
  story: null,
  rating: null,
  visited_on: '2026-12-08',
  tasting: null,
  published_at: null,
  cafe: {
    id: 'c1',
    name: 'Pace Coffee',
    city: 'Santiago',
    country: 'Chile',
    pinned: true,
  },
  photos: [],
  narrations: [],
  instagram: { children: [], container: null, media: null, permalink: null },
  needs: ['title', 'rating'],
  ...over,
});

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

module('Integration | Studio | capture page', function (hooks) {
  setupRenderingTest(hooks);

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
    await page.items.should.deep.equal([
      'Photo 1',
      'Clip 2, site only',
      'Clip 3',
      'Photo 4, site only',
    ]);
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
    await page.takes.should.deep.equal([
      'Take 1 · 1:12 · Transcribed',
      'Take 2 · Failed Transcribe',
    ]);
    await page.transcribe(2);
    await settled();
    assert.deepEqual(asked, ['t2']);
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
    await page.polish();
    await settled();
    await page.edits.should.deep.equal([
      'Um, so this place → This place ✕',
      'Pace Coffee → @pacecoffeecl ✕',
    ]);
    await page.notes.should.deep.equal(['"right on the corner" is plain.']);
    await page.reject(2);
    await settled();
    assert.strictEqual(
      await page.value('Caption'),
      'This place is right on the corner Pace Coffee #worldcoffeetour',
    );
  });

  test('"Save the text" saves the caption, the story, the rating and a title from the cafe', async function (assert) {
    const saved: Partial<PostFields>[] = [];
    const p = spoken();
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
    await page.polish();
    await settled();
    await page.rate('5');
    await settled();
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
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.canPublish.should.equal(true);
    await page.publish();
    await settled();
    assert.strictEqual(calls, 3);
    await page.status.should.equal(
      'Posted to Instagram and to worldcoffeetour.com.',
    );
    await page.permalink.should.equal('https://www.instagram.com/p/abc/');
  });

  test('Publish waits until the post has what the site needs', async function () {
    const p = post({ needs: ['rating'], caption: 'Good #worldcoffeetour' });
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
    await page.canPublish.should.equal(false);
    await page.status.should.equal('Before you publish, add: rating.');
  });

  test('Publish saves the typed caption and the rating first, then publishes', async function (assert) {
    const steps: string[] = [];
    let current = post({ title: 'Pace Coffee', needs: ['rating'] });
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
    await page.canPublish.should.equal(false);
    await page.rate('4');
    await settled();
    await page.typeCaption('Good spro #worldcoffeetour');
    await settled();
    await page.canPublish.should.equal(true);
    await page.publish();
    await settled();
    assert.deepEqual(steps, [
      'save rating',
      'save caption,slug,story',
      'publish',
    ]);
  });
});
