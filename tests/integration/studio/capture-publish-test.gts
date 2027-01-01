import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import {
  find,
  findAll,
  render,
  settled,
  waitFor,
  waitUntil,
} from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import CapturePage, {
  type PolishAnswer,
  type PublishAnswer,
} from '../../../studio/capture-page';
import type { PostResult, StudioPostDetail } from '../../../studio/types';
import { fakeDevices } from 'worldcoffeetour/tests/helpers/fake-devices';
import { StudioCaptureHarness } from 'worldcoffeetour/tests/harnesses/studio-capture.harness';
import { StudioDictateHarness } from 'worldcoffeetour/tests/harnesses/studio-dictate.harness';
import { dragItem } from 'worldcoffeetour/tests/harnesses/studio-photos.harness';

const READY = 'Ready to publish. You cannot undo an Instagram post.';
const COUNTS = 'Posts to Instagram and the site in 5 s.';

const photo = (id: string) => ({
  id,
  url: `https://store.public.blob.vercel-storage.com/posts/p/${id}.jpeg`,
  caption: null,
  width: 10,
  height: 10,
  media_type: 'image/jpeg',
  poster_url: null,
});

/** A draft that has all that a publish needs. */
const draft = (ids = ['a', 'b']): StudioPostDetail => ({
  id: 'p',
  slug: 'pace-coffee',
  status: 'draft',
  title: 'Pace Coffee',
  caption: 'On point #worldcoffeetour',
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
  photos: ids.map(photo),
  narrations: [
    {
      id: 't0',
      url: 'https://store.public.blob.vercel-storage.com/posts/p/voice.m4a',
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
  needs: [],
});

const refused = () =>
  Promise.resolve<PostResult>({ ok: false, message: 'not in this test' });
const none = () => Promise.resolve([]);
const noPolish = () =>
  Promise.resolve<PolishAnswer>({ ok: false, message: 'no' });
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** Clicks the buttons with no wait for the work that a click starts, as a click of the harness has. */
async function clickNow(...names: string[]) {
  const named = (name: string) =>
    findAll('button').find(
      (b) => (b.ariaLabel ?? b.textContent.trim()) === name,
    );
  for (const name of names) {
    await waitUntil(() => named(name));
    named(name)!.click();
    await pause(50);
  }
}
const noSpeech = () => Promise.resolve({ ok: true as const, text: '' });

/** The server of the test: it records what the page does, and a test changes what it answers. */
class Server {
  post = draft();
  did: string[] = [];
  countdown = 5;
  undoMs = 5000;
  ok = (): Promise<PostResult> =>
    Promise.resolve({ ok: true, post: this.post });
  upload = this.ok;
  onMedia = () => this.upload();
  onRemove = (id: string): Promise<PostResult> => {
    this.did.push(`remove ${id}`);
    this.post = {
      ...this.post,
      photos: this.post.photos.filter((p) => p.id !== id),
    };
    return this.ok();
  };
  remove = (id: string) => this.onRemove(id);
  onSave = () => {
    this.did.push('save');
    return this.ok();
  };
  onSchedule = () => {
    this.did.push('schedule');
    return this.ok();
  };
  polish = noPolish;
  onPolish = () => this.polish();
  onPublish = () => {
    this.did.push('publish');
    return Promise.resolve<PublishAnswer>({
      ok: true,
      post: { ...this.post, status: 'published' },
    });
  };
}

module('Integration | studio | capture publish', function (hooks) {
  setupRenderingTest(hooks);
  let undoDevices: () => Promise<void>;
  hooks.beforeEach(() => {
    undoDevices = fakeDevices();
  });
  hooks.afterEach(() => undoDevices());

  async function open(server: Server) {
    await render(
      <template>
        <CapturePage
          @post={{server.post}}
          @onSearchCafes={{none}}
          @onCafe={{refused}}
          @onNewCafe={{refused}}
          @onMedia={{server.onMedia}}
          @onRemoveMedia={{server.remove}}
          @onOrder={{server.ok}}
          @onVoice={{refused}}
          @onTranscribe={{refused}}
          @onDirect={{noSpeech}}
          @onPolish={{server.onPolish}}
          @countdown={{server.countdown}}
          @undoMs={{server.undoMs}}
          @onSave={{server.onSave}}
          @onPublish={{server.onPublish}}
          @onSchedule={{server.onSchedule}}
        />
      </template>,
    );
    return new StudioCaptureHarness(ember());
  }
  type Page = Awaited<ReturnType<typeof open>>;

  async function shoot(page: Page) {
    await waitFor('[data-testid="shutter"]:not([disabled])', { timeout: 3000 });
    await page.shoot();
  }

  module('the countdown stops', function () {
    for (const [name, edit] of [
      ['a tap in the caption', (page: Page) => page.touchCaption()],
      ['a dictation', () => new StudioDictateHarness(ember()).tap('Caption')],
      ['a new order of the slides', () => dragItem('Drag slide 2', 1)],
    ] as const)
      test(`at ${name}`, async function (assert) {
        const server = new Server();
        const page = await open(server);
        await page.step('Post');
        await page.status.should.equal(COUNTS);
        await edit(page);
        await page.status.should.equal(READY);
        await page.canPublish.should.equal(true);
        assert.deepEqual(server.did, []);
      });
  });

  test('Publish waits for a photo that still uploads, and says why', async function (assert) {
    const server = new Server();
    let done: (r: PostResult) => void = () => {};
    server.upload = () => new Promise<PostResult>((r) => (done = r));
    const page = await open(server);
    await shoot(page);
    await page.step('Post');
    await page.status.should.equal(
      '1 shot is still uploading. You can publish when it finishes.',
    );
    await page.canPublish.should.equal(false);
    await page.canPostLater.should.equal(false);

    done({ ok: true, post: draft(['a', 'b', 'c']) });
    await page.canPublish.should.equal(true);
    // No countdown starts by itself: Joe can look at the new photo first.
    await page.status.should.equal(READY);
    assert.deepEqual(server.did, []);
  });

  test('Publish waits for a photo that failed: Retry sends it, and Remove gives it up', async function (assert) {
    const server = new Server();
    server.upload = () =>
      Promise.resolve({ ok: false, message: 'The photo is too large.' });
    const page = await open(server);
    await shoot(page);
    await waitFor('.shot-stack.has-failed');
    await page.step('Post');
    await page.status.should.equal(
      '1 shot did not upload. Go back to Shoot to try it again or remove it.',
    );
    await page.canPublish.should.equal(false);

    await page.step('Shoot');
    await page.openShots();
    await page.retryUpload();
    await settled();
    await page.items.should.deep.equal([
      'Photo 1',
      'Photo 2',
      'Photo, upload failed',
    ]);
    await page.dropUpload('photo');
    await page.items.should.deep.equal(['Photo 1', 'Photo 2']);
    await page.step('Post');
    await page.status.should.equal(COUNTS);
    assert.deepEqual(server.did, []);
  });

  test('Publish deletes a removed photo first, and the preview does not show it', async function (assert) {
    const server = new Server();
    const page = await open(server);
    await page.openShots();
    await page.removeShot('photo 1');
    await page.step('Post');
    await page.slides.should.have.length(1);
    await page.wait();
    await page.publish();
    assert.deepEqual(server.did, ['remove a', 'save', 'publish']);
  });

  test('a removed photo that the server keeps stops the publish, and the next one goes', async function (assert) {
    const server = new Server();
    const page = await open(server);
    await page.openShots();
    await page.removeShot('photo 1');
    await page.step('Post');
    await page.wait();
    server.onRemove = () =>
      Promise.resolve({ ok: false, message: 'The photo is still there.' });
    await page.publish();
    assert.deepEqual(server.did, []);
    await page.status.should.equal(
      'Photo 1 is still in the post. The photo is still there.',
    );
    await page.publish();
    assert.deepEqual(server.did, ['save', 'publish']);
  });

  test('a refused delete stops a countdown that runs', async function (assert) {
    const server = new Server();
    server.countdown = 1;
    server.undoMs = 300;
    server.onRemove = () =>
      Promise.resolve({ ok: false, message: 'No connection. Try again.' });
    const page = await open(server);
    await page.openShots();
    await page.removeShot('photo 1');
    await page.step('Post');
    await pause(1600);
    assert.deepEqual(server.did, []);
    await page.status.should.equal(
      'Photo 1 is still in the post. No connection. Try again.',
    );
    await page.canPublish.should.equal(true);
  });

  test('Publish waits for all the deletes, not only the last one', async function (assert) {
    const server = new Server();
    server.post = draft(['a', 'b', 'c']);
    const answers: ((r: PostResult) => void)[] = [];
    server.remove = () => new Promise<PostResult>((r) => answers.push(r));
    const page = await open(server);
    await page.openShots();
    await page.removeShot('photo 1');
    await clickNow(
      'Remove photo 1',
      'Next',
      'Next',
      'Wait, let me edit',
      'Publish to Instagram and the site',
    );
    assert.strictEqual(answers.length, 2);
    answers[1]!({ ok: true, post: draft(['a', 'c']) });
    await pause(50);
    assert.deepEqual(server.did, []);
    answers[0]!({ ok: false, message: 'No connection. Try again.' });
    await settled();
    assert.deepEqual(server.did, []);
  });

  test('a shot that comes in during the countdown stops it', async function (assert) {
    const server = new Server();
    server.countdown = 1;
    // The camera needs time to make the JPEG: the Post step opens before the upload starts.
    const canvas = HTMLCanvasElement.prototype;
    const real = Object.getOwnPropertyDescriptor(canvas, 'toBlob')!;
    const toBlob = real.value as (
      this: HTMLCanvasElement,
      ...args: Parameters<HTMLCanvasElement['toBlob']>
    ) => void;
    canvas.toBlob = function (...args) {
      setTimeout(() => toBlob.apply(this, args), 500);
    };
    try {
      let done: (r: PostResult) => void = () => {};
      server.upload = () => new Promise<PostResult>((r) => (done = r));
      const page = await open(server);
      await waitFor('[data-testid="shutter"]:not([disabled])');
      await clickNow('Take photo', 'Next', 'Next');
      await page.status.should.equal('Posts to Instagram and the site in 1 s.');
      await waitUntil(
        () =>
          find('[data-testid="capture-status"]')?.textContent.includes(
            'still uploading',
          ),
        { timeout: 3000 },
      );
      done({ ok: true, post: draft(['a', 'b', 'c']) });
      await pause(1300);
      await page.status.should.equal(READY);
      assert.deepEqual(server.did, []);
    } finally {
      Object.defineProperty(canvas, 'toBlob', real);
    }
  });

  test('a photo that the server kept, but the page gave up, stops the publish', async function (assert) {
    const server = new Server();
    server.upload = () => {
      // The server has the photo, and its answer is lost.
      server.post = draft(['a', 'b', 'c']);
      return Promise.resolve({ ok: false, message: 'No connection.' });
    };
    const page = await open(server);
    await shoot(page);
    await waitFor('.shot-stack.has-failed');
    await page.openShots();
    await page.dropUpload('photo');
    await page.step('Post');
    await page.wait();
    await page.publish();
    assert.deepEqual(server.did, ['save']);
    await page.status.should.equal(
      'The post has a shot that did not show here. Look at it, then publish.',
    );
    await page.slides.should.have.length(3);
    await page.publish();
    assert.deepEqual(server.did, ['save', 'save', 'publish']);
  });

  test('Publish waits for a caption that Claude still writes', async function (assert) {
    const server = new Server();
    let done: (r: PolishAnswer) => void = () => {};
    server.polish = () => new Promise<PolishAnswer>((r) => (done = r));
    const page = await open(server);
    await page.step('Rate and tell');
    await page.polish();
    await page.step('Post');
    await page.status.should.equal(
      'Polishing in your voice. This takes up to a minute.',
    );
    await page.canPublish.should.equal(false);
    done({ ok: false, message: 'no' });
    await page.canPublish.should.equal(true);
    assert.deepEqual(server.did, []);
  });

  test('a draft whose only photo is removed does not open Talk', async function () {
    const server = new Server();
    server.post = draft(['a']);
    const page = await open(server);
    await page.openShots();
    await page.removeShot('photo 1');
    await page.next();
    await page.lockNote.should.equal('Take a photo or a clip first.');
    await page.currentStep.should.equal('Shoot');
  });
});
