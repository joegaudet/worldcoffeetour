import { module, test } from 'qunit';
import type ApplicationInstance from '@ember/application/instance';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render, settled } from '@ember/test-helpers';
import { tracked } from '@glimmer/tracking';
import { ember } from '@harnessed-ts/ember';
import PostPage from '../../../studio/post-page';
import { registerButtonIcons } from '@ember-formwright/ember';
import { STUDIO_FORM_ICONS } from '../../../studio/form-icons';
import type { PostResult, StudioPostDetail } from '../../../studio/types';
import type { PostFields, PostStatus } from '../../../server/posts-store';
import { StudioDictateHarness } from 'worldcoffeetour/tests/harnesses/studio-dictate.harness';
import { fakeDevices } from 'worldcoffeetour/tests/helpers/fake-devices';
import { StudioPostHarness } from 'worldcoffeetour/tests/harnesses/studio-post.harness';

const draft = (over: Partial<StudioPostDetail> = {}): StudioPostDetail => ({
  id: 'ig',
  slug: 'ig-dgl8',
  status: 'draft',
  title: 'Fitting that the first stop',
  caption: 'Fitting that the first stop on the #worldcoffeetour',
  story: null,
  rating: null,
  visited_on: '2025-09-12',
  tasting: null,
  published_at: null,
  publish_at: null,
  publish_error: null,
  cafe: {
    id: 'c-ig',
    name: 'Fitting that the first stop',
    city: null,
    country: null,
    pinned: false,
  },
  photos: [],
  narrations: [],
  instagram: { children: [], container: null, media: null, permalink: null },
  created_by: null,
  source: 'studio',
  can: { update: true, publish: true, delete: true },
  needs: ['title', 'cafe', 'rating'],
  ...over,
});

const complete = draft({
  title: 'Cafe del Callejón',
  rating: '5',
  cafe: {
    id: 'c-callejon',
    name: 'Cafe del Callejón',
    city: 'Valparaíso',
    country: 'Chile',
    pinned: true,
  },
  needs: ['story'],
});

class EditState {
  @tracked editing = '';
}

const noCafes = () => Promise.resolve([]);
const noCafe = () =>
  Promise.resolve<PostResult>({ ok: false, message: 'No cafe change here.' });

module('Integration | Studio | post page', function (hooks) {
  setupRenderingTest(hooks);
  let restore: () => Promise<void>;
  hooks.afterEach(async function () {
    await restore();
  });
  hooks.beforeEach(function () {
    restore = fakeDevices();
    // The cafe panel links to the cafe page.
    (this.owner as ApplicationInstance).setupRouter();
  });

  module('the review of a post on a phone', function () {
    const noSave = () =>
      Promise.resolve<PostResult>({ ok: true, post: complete });
    const story = draft({
      title: 'Sam James',
      rating: '3',
      story: 'We came in from the rain.',
      cafe: {
        id: 'c',
        name: 'Sam James',
        city: 'Toronto',
        country: 'Canada',
        pinned: true,
      },
      needs: ['rating'],
    });

    test('it shows the post for review, with Edit and Photos, and no form', async function (assert) {
      let interviews = 0;
      const interview = () => interviews++;
      const asked: string[] = [];
      const edit = (what: string) => asked.push(what);
      await render(
        <template>
          <PostPage
            @onSearchCafes={{noCafes}}
            @onCafe={{noCafe}}
            @onNewCafe={{noCafe}}
            @onUploadPhoto={{noCafe}}
            @onPhotoCaption={{noCafe}}
            @onPhotoOrder={{noCafe}}
            @onRemovePhoto={{noCafe}}
            @post={{story}}
            @onSave={{noSave}}
            @onStatus={{noSave}}
            @layout="review"
            @onEdit={{edit}}
            @onInterview={{interview}}
          />
        </template>,
      );
      const page = new StudioPostHarness(ember());
      await page.interview();
      assert.strictEqual(
        interviews,
        1,
        'Interview opens the Talk step of the post',
      );
      assert.strictEqual(await page.heading(), 'Sam James');
      assert.strictEqual(await page.status(), 'Draft');
      assert.strictEqual(
        await page.review(),
        'Toronto, Canada · 3 cups · 2025-09-12 Needs rating Caption Fitting that the first stop on the #worldcoffeetour Story We came in from the rain.',
      );
      assert.false(await page.hasForm(), 'the form is the next page');
      await page.edit();
      await page.photos();
      assert.deepEqual(asked, ['form', 'photos']);
    });

    test('the rail goes back to the posts from the review, and to the review from the form', async function (assert) {
      const crumbs = this.owner.lookup('service:studio-crumbs');
      const state = new EditState();
      const edit = (what: string) => (state.editing = what);
      await render(
        <template>
          <PostPage
            @onSearchCafes={{noCafes}}
            @onCafe={{noCafe}}
            @onNewCafe={{noCafe}}
            @onUploadPhoto={{noCafe}}
            @onPhotoCaption={{noCafe}}
            @onPhotoOrder={{noCafe}}
            @onRemovePhoto={{noCafe}}
            @post={{story}}
            @onSave={{noSave}}
            @onStatus={{noSave}}
            @layout="review"
            @editing={{state.editing}}
            @onEdit={{edit}}
          />
        </template>,
      );
      const page = new StudioPostHarness(ember());
      await settled();
      assert.strictEqual(crumbs.back?.label, 'Back to Posts');
      await page.edit();
      await settled();
      assert.true(await page.hasForm(), 'Edit pushes the form');
      assert.strictEqual(crumbs.back?.label, 'Back to Sam James');
      crumbs.back?.go();
      await settled();
      assert.false(await page.hasForm(), 'Back shows the review again');
      assert.strictEqual(crumbs.back?.label, 'Back to Posts');
    });

    test('the form has a microphone in Caption, Story and Notes; the words go into the field', async function (assert) {
      const speech = () =>
        Promise.resolve({ ok: true as const, text: 'Um, four cups.' });
      await render(
        <template>
          <PostPage
            @onSearchCafes={{noCafes}}
            @onCafe={{noCafe}}
            @onNewCafe={{noCafe}}
            @onUploadPhoto={{noCafe}}
            @onPhotoCaption={{noCafe}}
            @onPhotoOrder={{noCafe}}
            @onRemovePhoto={{noCafe}}
            @post={{story}}
            @onSave={{noSave}}
            @onStatus={{noSave}}
            @onSpeech={{speech}}
            @layout="form"
          />
        </template>,
      );
      const fields = new StudioDictateHarness(ember());
      await fields.buttons.should.deep.equal([
        'Dictate into Caption',
        'Dictate into Story',
        'Dictate into Notes',
      ]);
      const before = await fields.value('Caption');
      await fields.tap('Caption');
      await fields.tap('Caption');
      await settled();
      assert.strictEqual(await fields.value('Caption'), `${before} Four cups.`);
    });

    test('on a desktop the page is the form, and the rail has no Back', async function (assert) {
      await render(
        <template>
          <PostPage
            @onSearchCafes={{noCafes}}
            @onCafe={{noCafe}}
            @onNewCafe={{noCafe}}
            @onUploadPhoto={{noCafe}}
            @onPhotoCaption={{noCafe}}
            @onPhotoOrder={{noCafe}}
            @onRemovePhoto={{noCafe}}
            @post={{story}}
            @onSave={{noSave}}
            @onStatus={{noSave}}
            @layout="form"
          />
        </template>,
      );
      assert.true(await new StudioPostHarness(ember()).hasForm());
      assert.strictEqual(this.owner.lookup('service:studio-crumbs').back, null);
    });
  });

  test('it shows the post, its status and what it still needs', async function (assert) {
    const post = draft();
    const noSave = () => Promise.resolve<PostResult>({ ok: true, post });
    await render(
      <template>
        <PostPage
          @onSearchCafes={{noCafes}}
          @onCafe={{noCafe}}
          @onNewCafe={{noCafe}}
          @onUploadPhoto={{noCafe}}
          @onPhotoCaption={{noCafe}}
          @onPhotoOrder={{noCafe}}
          @onRemovePhoto={{noCafe}}
          @post={{post}}
          @onSave={{noSave}}
          @onStatus={{noSave}}
        />
      </template>,
    );
    const page = new StudioPostHarness(ember());
    await page.crumbs.should.deep.equal([
      'Posts',
      'Fitting that the first stop',
    ]);
    await page.heading.should.equal('Fitting that the first stop');
    await page.status.should.equal('Draft');
    await page.needs.should.deep.equal(['title', 'cafe', 'rating']);
    await page.readOnlyNote.should.be.null();
    assert.strictEqual(
      await page.value('Title'),
      'Fitting that the first stop',
    );
    assert.strictEqual(await page.value('Slug'), 'ig-dgl8');
  });

  test('a post that the user cannot change shows with no Save and no status buttons', async function () {
    const post = draft({
      can: { update: false, publish: false, delete: false },
    });
    const noSave = () => Promise.resolve<PostResult>({ ok: true, post });
    await render(
      <template>
        <PostPage
          @onSearchCafes={{noCafes}}
          @onCafe={{noCafe}}
          @onNewCafe={{noCafe}}
          @onUploadPhoto={{noCafe}}
          @onPhotoCaption={{noCafe}}
          @onPhotoOrder={{noCafe}}
          @onRemovePhoto={{noCafe}}
          @post={{post}}
          @onSave={{noSave}}
          @onStatus={{noSave}}
        />
      </template>,
    );
    const page = new StudioPostHarness(ember());
    await page.readOnlyNote.should.equal(
      'You can read this post. Only its author or an owner can change it.',
    );
    await page.actions.should.eql([]);
    await page.canEdit.should.equal(false);
  });

  test('Save sends only the fields of the schema, and shows the saved post', async function (assert) {
    const saved: PostFields[] = [];
    const save = (fields: PostFields) => {
      saved.push(fields);
      return Promise.resolve<PostResult>({
        ok: true,
        post: { ...draft(), title: fields.title, needs: ['cafe', 'rating'] },
      });
    };
    const post = draft();
    const noStatus = () => Promise.resolve<PostResult>({ ok: true, post });
    await render(
      <template>
        <PostPage
          @onSearchCafes={{noCafes}}
          @onCafe={{noCafe}}
          @onNewCafe={{noCafe}}
          @onUploadPhoto={{noCafe}}
          @onPhotoCaption={{noCafe}}
          @onPhotoOrder={{noCafe}}
          @onRemovePhoto={{noCafe}}
          @post={{post}}
          @onSave={{save}}
          @onStatus={{noStatus}}
        />
      </template>,
    );
    const page = new StudioPostHarness(ember());
    await page.fill('Title', 'Cafe del Callejón');
    await page.clickSave();
    await settled();
    assert.deepEqual(saved, [
      {
        title: 'Cafe del Callejón',
        slug: 'ig-dgl8',
        visited_on: '2025-09-12',
        caption: 'Fitting that the first stop on the #worldcoffeetour',
      },
    ]);
    await page.heading.should.equal('Cafe del Callejón');
    await page.needs.should.deep.equal(['cafe', 'rating']);
    await page.message.should.equal('Saved.');
  });

  test('with the studio icons registered, Save shows its icon', async function (assert) {
    registerButtonIcons(this.owner, STUDIO_FORM_ICONS);
    const post = draft();
    const keep = () => Promise.resolve<PostResult>({ ok: true, post });
    await render(
      <template>
        <PostPage
          @onSearchCafes={{noCafes}}
          @onCafe={{noCafe}}
          @onNewCafe={{noCafe}}
          @onUploadPhoto={{noCafe}}
          @onPhotoCaption={{noCafe}}
          @onPhotoOrder={{noCafe}}
          @onRemovePhoto={{noCafe}}
          @post={{post}}
          @onSave={{keep}}
          @onStatus={{keep}}
        />
      </template>,
    );
    const page = new StudioPostHarness(ember());
    assert.true(await page.saveHasIcon());
  });

  test('it shows the error of a save that the server refuses', async function () {
    const post = draft();
    const refuse = () =>
      Promise.resolve<PostResult>({
        ok: false,
        message: 'Another post has the slug "x".',
      });
    await render(
      <template>
        <PostPage
          @onSearchCafes={{noCafes}}
          @onCafe={{noCafe}}
          @onNewCafe={{noCafe}}
          @onUploadPhoto={{noCafe}}
          @onPhotoCaption={{noCafe}}
          @onPhotoOrder={{noCafe}}
          @onRemovePhoto={{noCafe}}
          @post={{post}}
          @onSave={{refuse}}
          @onStatus={{refuse}}
        />
      </template>,
    );
    const page = new StudioPostHarness(ember());
    await page.clickSave();
    await page.message.should.equal('Another post has the slug "x".');
  });

  test('a draft that needs a title, a cafe or a rating cannot be published', async function (assert) {
    const post = draft();
    const ok = () => Promise.resolve<PostResult>({ ok: true, post });
    await render(
      <template>
        <PostPage
          @onSearchCafes={{noCafes}}
          @onCafe={{noCafe}}
          @onNewCafe={{noCafe}}
          @onUploadPhoto={{noCafe}}
          @onPhotoCaption={{noCafe}}
          @onPhotoOrder={{noCafe}}
          @onRemovePhoto={{noCafe}}
          @post={{post}}
          @onSave={{ok}}
          @onStatus={{ok}}
        />
      </template>,
    );
    const page = new StudioPostHarness(ember());
    await page.actions.should.deep.equal(['Publish', 'Archive']);
    assert.false(await page.isEnabled('Publish'));
  });

  test('Publish publishes a complete draft, and then offers Unpublish, Archive and the site link', async function (assert) {
    const asked: PostStatus[] = [];
    const setStatus = (to: PostStatus) => {
      asked.push(to);
      return Promise.resolve<PostResult>({
        ok: true,
        post: {
          ...complete,
          status: to,
          published_at: '2026-12-08T06:00:00.000Z',
        },
      });
    };
    const ok = () => Promise.resolve<PostResult>({ ok: true, post: complete });
    await render(
      <template>
        <PostPage
          @onSearchCafes={{noCafes}}
          @onCafe={{noCafe}}
          @onNewCafe={{noCafe}}
          @onUploadPhoto={{noCafe}}
          @onPhotoCaption={{noCafe}}
          @onPhotoOrder={{noCafe}}
          @onRemovePhoto={{noCafe}}
          @post={{complete}}
          @onSave={{ok}}
          @onStatus={{setStatus}}
        />
      </template>,
    );
    const page = new StudioPostHarness(ember());
    assert.true(await page.isEnabled('Publish'));
    await page.act('Publish');
    await settled();
    assert.deepEqual(asked, ['published']);
    await page.status.should.equal('Published');
    await page.actions.should.deep.equal(['Unpublish', 'Archive']);
    await page.siteLink.should.equal('/coffee/ig-dgl8/');
    await page.message.should.equal('Published.');
  });

  test('it warns before the tab closes with changes that are not saved', async function (assert) {
    const post = draft();
    const save = () => Promise.resolve<PostResult>({ ok: true, post });
    await render(
      <template>
        <PostPage
          @onSearchCafes={{noCafes}}
          @onCafe={{noCafe}}
          @onNewCafe={{noCafe}}
          @onUploadPhoto={{noCafe}}
          @onPhotoCaption={{noCafe}}
          @onPhotoOrder={{noCafe}}
          @onRemovePhoto={{noCafe}}
          @post={{post}}
          @onSave={{save}}
          @onStatus={{save}}
        />
      </template>,
    );
    const leave = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    assert.false(leave(), 'no warning with no change');
    const page = new StudioPostHarness(ember());
    await page.fill('Title', 'Cafe del Callejón');
    assert.true(leave(), 'a warning after a change');
    await page.clickSave();
    await settled();
    assert.false(leave(), 'no warning after the save');
  });

  test('Delete asks once more, then deletes the draft; a published post has no Delete', async function (assert) {
    let deleted = 0;
    const remove = () => {
      deleted++;
      return Promise.resolve({ ok: true as const });
    };
    const saved = () =>
      Promise.resolve<PostResult>({ ok: true, post: draft() });
    const ok = (to: PostStatus) =>
      Promise.resolve<PostResult>({
        ok: true,
        post: { ...draft(), status: to },
      });
    const noCafes = () => Promise.resolve([]);
    const noCafe = () =>
      Promise.resolve<PostResult>({ ok: false, message: 'no' });
    const post = draft();
    await render(
      <template>
        <PostPage
          @onSearchCafes={{noCafes}}
          @onCafe={{noCafe}}
          @onNewCafe={{noCafe}}
          @onUploadPhoto={{noCafe}}
          @onPhotoCaption={{noCafe}}
          @onPhotoOrder={{noCafe}}
          @onRemovePhoto={{noCafe}}
          @post={{post}}
          @onSave={{saved}}
          @onStatus={{ok}}
          @onDelete={{remove}}
        />
      </template>,
    );
    const page = new StudioPostHarness(ember());
    await page.actions.should.deep.equal(['Publish', 'Archive', 'Delete']);
    await page.act('Delete');
    await settled();
    assert.strictEqual(deleted, 0, 'the first tap only asks');
    await page.actions.should.deep.equal([
      'Publish',
      'Archive',
      'Delete for good',
    ]);
    await page.act('Delete for good');
    await settled();
    assert.strictEqual(deleted, 1);

    const live = draft({ status: 'published' });
    await render(
      <template>
        <PostPage
          @onSearchCafes={{noCafes}}
          @onCafe={{noCafe}}
          @onNewCafe={{noCafe}}
          @onUploadPhoto={{noCafe}}
          @onPhotoCaption={{noCafe}}
          @onPhotoOrder={{noCafe}}
          @onRemovePhoto={{noCafe}}
          @post={{live}}
          @onSave={{saved}}
          @onStatus={{ok}}
          @onDelete={{remove}}
        />
      </template>,
    );
    await page.actions.should.deep.equal(['Unpublish', 'Archive']);
  });
});
