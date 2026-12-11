import { module, test } from 'qunit';
import type ApplicationInstance from '@ember/application/instance';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render, settled, waitUntil } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import PostsPage from '../../../studio/posts-page';
import StudioShell from '../../../studio/studio-shell';
// The rules that show "New post" and "New at a cafe" only on a desktop.
import '../../../studio/studio.css';
import {
  allowStudio,
  OWNER_PAGES,
  resetStudioAuthz,
} from 'worldcoffeetour/tests/helpers/studio-authz';
import type { StudioPostList } from '../../../studio/types';
import { StudioPostsHarness } from 'worldcoffeetour/tests/harnesses/studio-posts.harness';

const LIST: StudioPostList = {
  counts: { all: 2, draft: 1, published: 1, archived: 0 },
  posts: [
    {
      id: 'b',
      slug: 'b',
      title: 'Fitting that the first stop on the  in Valpo happened to be',
      caption: 'Fitting that…',
      status: 'draft',
      rating: null,
      visited: '2025-09-12',
      cafe: 'Cup of joe at analog',
      city: null,
      country: null,
      photos: 7,
      cover: null,
      hasStory: false,
      pinned: false,
      needs: ['title', 'cafe', 'rating'],
    },
    {
      id: 'a',
      slug: 'a',
      title: 'WIP Coffee',
      caption: 'A good cup',
      status: 'published',
      rating: '5',
      visited: '2025-08-29',
      cafe: 'WIP Coffee',
      city: 'Valparaíso',
      country: 'Chile',
      photos: 1,
      cover: null,
      hasStory: false,
      pinned: true,
      needs: ['story'],
    },
  ],
};

module('Integration | Studio | posts page', function (hooks) {
  setupRenderingTest(hooks);

  test('it shows the posts in a grid, with the place, the rating and what each still needs', async function () {
    const noop = () => {};
    await render(
      <template>
        <PostsPage
          @list={{LIST}}
          @status="all"
          @query=""
          @onStatus={{noop}}
          @onSearch={{noop}}
        />
      </template>,
    );
    const page = new StudioPostsHarness(ember());
    const grid = page.grid();
    await grid.rowCount.should.equal(2);
    await grid.cell(0, 'Title').text.should.contain('Valpo');
    await grid.cell(0, 'Place').text.should.equal('No cafe');
    await grid.cell(0, 'Needs').text.should.match(/^title\s+cafe\s+rating$/);
    await grid.cell(0, 'Status').text.should.equal('Draft');
    await grid.cell(1, 'Place').text.should.equal('Valparaíso, Chile');
    await grid.cell(1, 'Rating').text.should.equal('5');
  });

  test('a draft can be deleted from the grid after a second tap; a published post cannot', async function (assert) {
    const deleted: string[] = [];
    const remove = (id: string) => {
      deleted.push(id);
      return Promise.resolve({ ok: true as const });
    };
    const noop = () => {};
    await render(
      <template>
        <PostsPage
          @list={{LIST}}
          @status="all"
          @query=""
          @onStatus={{noop}}
          @onSearch={{noop}}
          @onDelete={{remove}}
          @layout="table"
        />
      </template>,
    );
    const page = new StudioPostsHarness(ember());
    await page.deletable.should.deep.equal([
      'Delete Fitting that the first stop on the  in Valpo happened to be',
    ]);
    await page.deletePost(
      'Fitting that the first stop on the  in Valpo happened to be',
    );
    await settled();
    assert.deepEqual(deleted, ['b']);
  });

  test('each row has icon buttons: Edit and Archive, View for a published post, Delete for a draft', async function (assert) {
    const archived: string[] = [];
    const archive = (id: string) => {
      archived.push(id);
      return Promise.resolve({ ok: true as const });
    };
    const remove = () => Promise.resolve({ ok: true as const });
    const noop = () => {};
    await render(
      <template>
        <PostsPage
          @list={{LIST}}
          @status="all"
          @query=""
          @onStatus={{noop}}
          @onSearch={{noop}}
          @onArchive={{archive}}
          @onDelete={{remove}}
          @layout="table"
        />
      </template>,
    );
    const page = new StudioPostsHarness(ember());
    const draft = 'Fitting that the first stop on the in Valpo happened to be';
    await page.rowActions.should.deep.equal([
      `Edit ${draft}`,
      `Archive ${draft}`,
      `Delete ${draft}`,
      'Edit WIP Coffee',
      'View WIP Coffee on the site',
      'Archive WIP Coffee',
    ]);
    await page.archive('WIP Coffee');
    await settled();
    assert.deepEqual(archived, ['a']);
  });

  test('a card has Delete too, and a refused delete says why', async function (assert) {
    const remove = () =>
      Promise.resolve({ ok: false as const, message: 'Not your post.' });
    const noop = () => {};
    await render(
      <template>
        <PostsPage
          @list={{LIST}}
          @status="all"
          @query=""
          @onStatus={{noop}}
          @onSearch={{noop}}
          @onDelete={{remove}}
          @layout="cards"
        />
      </template>,
    );
    const page = new StudioPostsHarness(ember());
    await page.deletePost(
      'Fitting that the first stop on the  in Valpo happened to be',
    );
    await settled();
    assert.strictEqual(await page.alert(), 'Not your post.');
  });

  test('Delete on a card takes the card away in the tap, and a refused delete puts it back', async function (assert) {
    (this.owner as ApplicationInstance).setupRouter();
    let answer: (value: { ok: false; message: string }) => void = () => {};
    const remove = () =>
      new Promise<{ ok: false; message: string }>((done) => (answer = done));
    const noop = () => {};
    await render(
      <template>
        <PostsPage
          @list={{LIST}}
          @status="all"
          @query=""
          @onStatus={{noop}}
          @onSearch={{noop}}
          @onDelete={{remove}}
          @layout="cards"
        />
      </template>,
    );
    const page = new StudioPostsHarness(ember());
    assert.strictEqual((await page.cards()).length, 2);
    // The server does not answer yet.
    void page.deletePost(
      'Fitting that the first stop on the  in Valpo happened to be',
    );
    await waitUntil(
      () =>
        document.querySelectorAll('[data-testid="studio-post-cards"] > li')
          .length === 1,
    );
    assert.true((await page.cards())[0]!.startsWith('WIP Coffee'));
    answer({ ok: false, message: 'Not your post.' });
    await settled();
    assert.strictEqual((await page.cards()).length, 2, 'the card is back');
    assert.strictEqual(await page.alert(), 'Not your post.');
  });

  test('a long list makes 30 cards first', async function (assert) {
    (this.owner as ApplicationInstance).setupRouter();
    const many: StudioPostList = {
      counts: { all: 80, draft: 0, published: 80, archived: 0 },
      posts: Array.from({ length: 80 }, (_, i) => ({
        ...LIST.posts[1]!,
        id: `p${i}`,
        title: `Post ${i}`,
      })),
    };
    const noop = () => {};
    await render(
      <template>
        <PostsPage
          @list={{many}}
          @status="all"
          @query=""
          @onStatus={{noop}}
          @onSearch={{noop}}
          @layout="cards"
        />
      </template>,
    );
    assert.dom('[data-testid="studio-post-cards"] > li').exists({ count: 30 });
  });

  test('the status buttons show the counts, and a click asks for that status', async function (assert) {
    const picked: string[] = [];
    const onStatus = (s: string) => picked.push(s);
    const noop = () => {};
    await render(
      <template>
        <PostsPage
          @list={{LIST}}
          @status="all"
          @query=""
          @onStatus={{onStatus}}
          @onSearch={{noop}}
        />
      </template>,
    );
    const page = new StudioPostsHarness(ember());
    await page.statuses.should.deep.equal([
      { label: 'All 2', on: true },
      { label: 'Drafts 1', on: false },
      { label: 'Published 1', on: false },
      { label: 'Archived 0', on: false },
    ]);
    await page.pickStatus(/^Drafts/);
    assert.deepEqual(picked, ['draft']);
  });

  test('Check Instagram is an action in the page header', async function (assert) {
    const noop = () => {};
    const check = () =>
      Promise.resolve({
        ok: true as const,
        result: { checked: 0, added: [], failed: [], more: false },
      });
    await render(
      <template>
        <PostsPage
          @list={{LIST}}
          @status="all"
          @query=""
          @onStatus={{noop}}
          @onSearch={{noop}}
          @onCheckInstagram={{check}}
        />
      </template>,
    );
    assert.deepEqual(await new StudioPostsHarness(ember()).actions(), [
      'Check Instagram',
    ]);
  });

  test('"New at a cafe" is an action in the page header, and starts a capture', async function (assert) {
    const noop = () => {};
    let started = 0;
    const capture = () => {
      started++;
    };
    await render(
      <template>
        <PostsPage
          @list={{LIST}}
          @status="all"
          @query=""
          @onStatus={{noop}}
          @onSearch={{noop}}
          @onNewCapture={{capture}}
        />
      </template>,
    );
    const page = new StudioPostsHarness(ember());
    assert.deepEqual(await page.actions(), ['New at a cafe']);
    await page.newCapture();
    assert.strictEqual(started, 1);
  });

  test('the search box asks for the words', async function (assert) {
    const searched: string[] = [];
    const onSearch = (q: string) => searched.push(q);
    const noop = () => {};
    await render(
      <template>
        <PostsPage
          @list={{LIST}}
          @status="all"
          @query=""
          @onStatus={{noop}}
          @onSearch={{onSearch}}
        />
      </template>,
    );
    await new StudioPostsHarness(ember()).search('valpo');
    assert.strictEqual(searched.at(-1), 'valpo');
  });

  test('the title of each post is a link to its editor', async function (assert) {
    (this.owner as ApplicationInstance).setupRouter();
    const noop = () => {};
    await render(
      <template>
        <PostsPage
          @list={{LIST}}
          @status="all"
          @query=""
          @onStatus={{noop}}
          @onSearch={{noop}}
        />
      </template>,
    );
    const link = document.querySelector(
      '[data-testid="studio-posts"] a[href="/studio/posts/b"]',
    );
    assert.strictEqual(
      link?.textContent?.trim(),
      'Fitting that the first stop on the  in Valpo happened to be',
    );
  });

  test('on a phone, each post is a card of one row: its place and rating, and one line for a post that is not published', async function (assert) {
    (this.owner as ApplicationInstance).setupRouter();
    const noop = () => {};
    await render(
      <template>
        <PostsPage
          @list={{LIST}}
          @status="all"
          @query=""
          @onStatus={{noop}}
          @onSearch={{noop}}
          @layout="cards"
        />
      </template>,
    );
    const page = new StudioPostsHarness(ember());
    assert.strictEqual(await page.title(), 'Posts 2', 'the count of all posts');
    await page.cards.should.deep.equal([
      'Fitting that the first stop on the in Valpo happened to be No cafe · 2025-09-12 Draft · needs title, cafe, rating',
      'WIP Coffee Valparaíso, Chile · 2025-08-29 · 5 cups',
    ]);
    const links = await page.cardLinks();
    assert.true(links[0]!.endsWith('/studio/posts/b'), links[0]);
    assert.dom('[data-testid="studio-posts"] [role="grid"]').doesNotExist();
  });

  test('"New post" is an action in the page header, and starts a draft', async function (assert) {
    const noop = () => {};
    let made = 0;
    const newPost = () => {
      made++;
    };
    await render(
      <template>
        <PostsPage
          @list={{LIST}}
          @status="all"
          @query=""
          @onStatus={{noop}}
          @onSearch={{noop}}
          @onNewCapture={{noop}}
          @onNewPost={{newPost}}
        />
      </template>,
    );
    const page = new StudioPostsHarness(ember());
    assert.deepEqual(await page.actions(), ['New post', 'New at a cafe']);
    await page.newPost();
    assert.strictEqual(made, 1);
  });

  test('on a wide screen, each column but the photo can be resized', async function (assert) {
    const noop = () => {};
    await render(
      <template>
        <PostsPage
          @list={{LIST}}
          @status="all"
          @query=""
          @onStatus={{noop}}
          @onSearch={{noop}}
          @layout="table"
        />
      </template>,
    );
    const handles = document.querySelectorAll(
      '[data-testid="studio-posts"] [role="separator"]',
    );
    assert.strictEqual(
      handles.length,
      7,
      'Title, Place, Visited, Rating, Photos, Needs, Status',
    );
  });

  module('in the studio shell', function (hooks) {
    hooks.beforeEach(function () {
      (this.owner as ApplicationInstance).setupRouter();
      allowStudio(...OWNER_PAGES, 'create:post');
    });
    hooks.afterEach(function () {
      resetStudioAuthz();
      globalThis.JOINERY_DEVICE_POSTURE = undefined;
    });

    const noop = () => {};
    const check = () =>
      Promise.resolve({
        ok: true as const,
        result: { checked: 0, added: [], failed: [], more: false },
      });
    const InShell = <template>
      <StudioShell @pending={{0}} @user={{null}}>
        <PostsPage
          @list={{LIST}}
          @status="all"
          @query=""
          @onStatus={{noop}}
          @onSearch={{noop}}
          @onCheckInstagram={{check}}
          @onNewCapture={{noop}}
          @onNewPost={{noop}}
        />
      </StudioShell>
    </template>;

    test('on a desktop the header shows "New post", "Check Instagram" and "New at a cafe"', async function (assert) {
      await render(<template><InShell /></template>);
      assert.deepEqual(await new StudioPostsHarness(ember()).shownActions(), [
        'New post',
        'Check Instagram',
        'New at a cafe',
      ]);
    });

    test('on the closed Duo the header shows no action: the rail has the camera, and the menu has "Check Instagram"', async function (assert) {
      globalThis.JOINERY_DEVICE_POSTURE = {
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
      await render(<template><InShell /></template>);
      assert.deepEqual(
        await new StudioPostsHarness(ember()).shownActions(),
        [],
      );
    });
  });
});
