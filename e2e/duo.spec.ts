import type { Page } from '@playwright/test';
import {
  CLOSED_DUO,
  OPEN_DUO,
  PHONE,
  expect,
  foldTo,
  openStudio,
  test,
} from './duo';

// The test user signs in with the API token: it cannot read the comments, so it has no Comments tab.
// It cannot read the users, so its menu has no Users row.
const SECTIONS = ['Posts', 'Calendar', 'Cafes'];

/** Records each motion of the studio (`data-nav` of the document), and a placeholder page. */
const watchMotion = (page: Page) =>
  page.evaluate(() => {
    const seen = {
      nav: [] as string[],
      now: undefined as string | undefined,
      placeholder: false,
    };
    Object.assign(globalThis, { motionSeen: seen });
    new MutationObserver(() => {
      const nav = document.documentElement.dataset['nav'];
      if (nav !== seen.now) {
        seen.now = nav;
        if (nav) seen.nav.push(nav);
      }
      // During a motion the screen shows the picture of the old page, not the document.
      if (!nav && document.querySelector('[data-testid="studio-loading"]'))
        seen.placeholder = true;
    }).observe(document.documentElement, {
      attributes: true,
      childList: true,
      subtree: true,
    });
  });

type Seen = { nav: string[]; placeholder: boolean };
const seenOf = (page: Page) =>
  page.evaluate(
    () => (globalThis as unknown as { motionSeen: Seen }).motionSeen,
  );
const motionSeen = async (page: Page) => (await seenOf(page)).nav;
const placeholderSeen = async (page: Page) => (await seenOf(page)).placeholder;

test.describe('the studio on the closed iPhone Duo', () => {
  test.beforeEach(async ({ page }) => {
    await openStudio(page, CLOSED_DUO);
  });

  test('Given the Posts page, Then the rail has the menu, the camera and the tabs, each in the strip and on top', async ({
    studio,
  }) => {
    await expect
      .poll(() => studio.rail.names())
      .toEqual(['Menu', 'New at a cafe', ...SECTIONS]);
    await expect.poll(() => studio.rail.chosen()).toBe('Posts');
    // The layout of the first page settles after the rail shows.
    await expect.poll(() => studio.rail.inStripAndOnTop()).toBe(true);
    await expect.poll(() => studio.rail.readout()).toContain('main*:5');
  });

  test('Given the Posts page, Then it has no top bar: the title with its count, the chips, and cards of one row', async ({
    page,
    studio,
  }) => {
    expect(await studio.posts.title()).toBe('Posts 40');
    await expect(page.getByTestId('studio-topbar')).toBeHidden();
    expect(await studio.posts.chips()).toEqual([
      'All 40',
      'Drafts 14',
      'Published 26',
      'Archived 0',
    ]);
    const cards = await studio.posts.cards(2);
    expect(cards[0]).toBe(
      'Cafe 28 Tokyo, Canada · 2026-11-28 Draft · needs rating',
    );
    expect(cards[1]).toBe('Cafe 27 Lisbon, Canada · 2026-11-27 · 2 cups');
  });

  test('Given the Posts page, Then no card starts pulled to the left', async ({
    page,
  }) => {
    const pulled = await page
      .locator('.studio-post-swipe')
      .evaluateAll((cards) => cards.filter((c) => c.scrollLeft > 0).length);
    expect(pulled).toBe(0);
  });

  test('Given a card pulled to the left, Then its actions have the height of the row and reach the edge of the page', async ({
    page,
  }) => {
    const swipe = page.locator('.studio-post-swipe').first();
    await swipe.evaluate((row) =>
      row.scrollTo({ left: row.scrollWidth, behavior: 'instant' }),
    );
    const gaps = await swipe.evaluate((row) => {
      const actions = [...row.querySelectorAll('.studio-row-action')].map((a) =>
        a.getBoundingClientRect(),
      );
      const last = actions.at(-1)!;
      const edge = document.querySelector('main')!.getBoundingClientRect();
      return {
        height: Math.round(row.getBoundingClientRect().height - last.height),
        edge: Math.round(edge.right - last.right),
        between: Math.round(actions[1]!.left - actions[0]!.right),
        label: getComputedStyle(
          row.querySelector('.studio-row-action')!,
          '::after',
        ).content,
      };
    });
    expect(gaps).toEqual({ height: 0, edge: 0, between: 0, label: '"Edit"' });
  });

  test('Given the list is scrolled, When I open a post and go back, Then Back is in the rail and the list is at the same place', async ({
    page,
    studio,
  }) => {
    const box = page.locator('main');
    // The list gets its full height a moment after it shows: set the place until it stays.
    await expect
      .poll(() => box.evaluate((main) => (main.scrollTop = 600)))
      .toBe(600);
    await expect.poll(() => box.evaluate((main) => main.scrollTop)).toBe(600);
    // A card that is in view, so the tap does not scroll the list.
    const title = await page.locator('.studio-post-card-title').evaluateAll(
      (titles) =>
        titles.find((t) => {
          const { top, bottom } = t.getBoundingClientRect();
          return top > 80 && bottom < 560;
        })?.textContent ?? '',
    );
    await studio.posts.open(title);

    await expect.poll(() => studio.post.isReview()).toBe(true);
    expect(await studio.post.heading()).toBe(title);
    expect(await studio.rail.names()).toEqual([
      'Back to Posts',
      'New at a cafe',
      ...SECTIONS,
    ]);
    expect(await box.evaluate((main) => main.scrollTop)).toBe(0);

    await studio.rail.tap('Back to Posts');
    await expect.poll(() => studio.posts.shows()).toBe(true);
    await expect
      .poll(() => box.evaluate((main) => Math.round(main.scrollTop / 100)))
      .toBe(6);
    expect((await studio.rail.names())[0]).toBe('Menu');
  });

  test('Given the review of a post, Then Edit and Photos are a footer at the bottom of the screen', async ({
    page,
    studio,
  }) => {
    await studio.posts.open('Cafe 20');
    await expect.poll(() => studio.post.isReview()).toBe(true);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const foot = document
            .querySelector('.studio-review-actions')!
            .getBoundingClientRect();
          return Math.round(innerHeight - foot.bottom);
        }),
      )
      .toBe(0);
  });

  test('Given the Posts page, When I open a post and go back, Then the post is pushed and popped, and no placeholder page shows between', async ({
    page,
    studio,
  }) => {
    await watchMotion(page);
    await studio.posts.open('Cafe 20');
    await expect.poll(() => studio.post.isReview()).toBe(true);
    await studio.rail.tap('Back to Posts');
    await expect.poll(() => studio.posts.shows()).toBe(true);
    await expect.poll(() => motionSeen(page)).toEqual(['push', 'pop']);
    expect(await placeholderSeen(page)).toBe(false);
  });

  test('Given the review of a post, When I press Interview, Then the capture of the post opens at Talk', async ({
    page,
    studio,
  }) => {
    // Cafe 1 has a photo: Talk opens only for a post with a shot.
    await page.goto('/studio/posts/p1');
    await expect.poll(() => studio.post.isReview()).toBe(true);
    await page.getByRole('button', { name: 'Interview' }).click();
    await expect(page).toHaveURL(/\/studio\/capture\/p1\?step=tell$/);
    await expect(
      page
        .locator('.capture-surface')
        .getByRole('heading', { name: 'How was it?' }),
    ).toBeVisible();
  });

  test('Given the review of a post, When I press Edit, Then the form shows, and Back goes to the review', async ({
    studio,
  }) => {
    await studio.posts.open('Cafe 20');
    await expect.poll(() => studio.post.isReview()).toBe(true);
    await studio.post.edit();
    await expect.poll(() => studio.post.isForm()).toBe(true);
    expect((await studio.rail.names())[0]).toBe('Back to Cafe 20');

    await studio.rail.tap('Back to Cafe 20');
    await expect.poll(() => studio.post.isReview()).toBe(true);
    expect((await studio.rail.names())[0]).toBe('Back to Posts');
  });

  test('Given the menu is open, Then it has no sections, and the rail keeps the menu button, the camera and the tabs', async ({
    studio,
  }) => {
    await studio.rail.tap('Menu');
    await expect.poll(() => studio.menu.isOpen()).toBe(true);
    expect(await studio.menu.name()).toBe('World Coffee Tour');
    expect(await studio.menu.user()).toBe('studio Studio');
    expect(await studio.menu.rows()).toEqual([
      'Check Instagram',
      'View the site',
      'Passkeys',
      'Sign out',
    ]);
    await expect
      .poll(() => studio.rail.names())
      .toEqual(['Menu', 'New at a cafe', ...SECTIONS]);
    expect(await studio.rail.inStripAndOnTop()).toBe(true);
  });

  test('Given the menu is open, When I tap a tab, Then the menu closes and the section shows', async ({
    page,
    studio,
  }) => {
    await studio.rail.tap('Menu');
    await expect.poll(() => studio.menu.isOpen()).toBe(true);
    await studio.rail.tap('Cafes');
    await expect(page).toHaveURL(/\/studio\/cafes/);
    await expect.poll(() => studio.menu.isOpen()).toBe(false);
    await expect.poll(() => studio.rail.chosen()).toBe('Cafes');
  });

  test('Given the Cafes page, Then the cafes are in groups by place, and the header of a group stays at the top', async ({
    page,
    studio,
  }) => {
    await studio.rail.tap('Cafes');
    await expect
      .poll(() => studio.cafes.heads())
      .toEqual([
        'Lisbon, Canada 10',
        'Mexico City, Canada 10',
        'Tokyo, Canada 10',
        'Toronto, Canada 10',
      ]);
    // A long name does not make a group wider than the page: each row ends before the rail.
    const widest = await page
      .locator('.studio-group-rows')
      .evaluateAll((rows) =>
        Math.max(...rows.map((r) => r.getBoundingClientRect().right)),
      );
    expect(widest).toBeLessThanOrEqual(382);
    const box = page.locator('main');
    await box.evaluate((main) => (main.scrollTop = 420));
    // The header of the group at the top of the screen is at the top edge of the page.
    await expect
      .poll(() =>
        page
          .getByTestId('studio-group-head')
          .first()
          .evaluate((head) => Math.round(head.getBoundingClientRect().top)),
      )
      .toBe(0);
  });

  test('Given the Cafes page, When I open a cafe, Then Back in the rail goes to the cafes', async ({
    page,
    studio,
  }) => {
    await studio.rail.tap('Cafes');
    await expect.poll(() => studio.cafes.heads()).not.toEqual([]);
    await studio.cafes.open('Cafe 4');
    await expect(page).toHaveURL(/\/studio\/cafes\/.+/);
    await expect
      .poll(async () => (await studio.rail.names())[0])
      .toBe('Back to Cafes');
    await studio.rail.tap('Back to Cafes');
    await expect(page).toHaveURL(/\/studio\/cafes$/);
  });

  test('Given a tab that I did not see, When the server is slow and I tap it, Then the tab marks at once and a placeholder page shows', async ({
    page,
    studio,
  }) => {
    await page.route('**/studio/api/calendar**', async (route) => {
      await new Promise((done) => setTimeout(done, 3000));
      await route.continue();
    });
    await studio.rail.tap('Calendar');
    await expect
      .poll(() => studio.rail.chosen(), { timeout: 800 })
      .toBe('Calendar');
    await expect(page.getByTestId('studio-loading')).toBeVisible({
      timeout: 800,
    });
  });

  test('Given I saw the Posts page, When the server is slow and I go to it again, Then it shows at once', async ({
    page,
    studio,
  }) => {
    await studio.rail.tap('Cafes');
    await expect(page).toHaveURL(/\/studio\/cafes/);
    // From here each answer of the API takes 3 seconds.
    await page.route('**/studio/api/**', async (route) => {
      await new Promise((done) => setTimeout(done, 3000));
      await route.continue();
    });
    const from = Date.now();
    await studio.rail.tap('Posts');
    await expect.poll(() => studio.posts.shows(), { timeout: 1500 }).toBe(true);
    expect(await studio.posts.title()).toBe('Posts 40');
    expect(Date.now() - from).toBeLessThan(1500);
  });
});

test.describe('the studio on a phone with no strip', () => {
  test('Given the Posts page, When I open a post, Then the review shows and Back floats in the place of the menu button', async ({
    page,
    studio,
  }) => {
    await openStudio(page, PHONE);
    await expect
      .poll(() => studio.rail.names())
      .toEqual(['Menu', 'New at a cafe']);
    await studio.posts.open('Cafe 20');
    await expect.poll(() => studio.post.isReview()).toBe(true);
    expect(await studio.rail.names()).toEqual([
      'Back to Posts',
      'New at a cafe',
    ]);
  });
});

test.describe('the studio on the open iPhone Duo', () => {
  test('Given the Posts page, When I choose a post, Then it shows beside the list, and the rail keeps the menu button', async ({
    page,
    studio,
  }) => {
    await openStudio(page, OPEN_DUO);
    // With no post chosen, the list has the full width: there is no empty pane.
    await expect(page.getByTestId('studio-split-empty')).toHaveCount(0);
    const list = page.locator('.studio-split-list');
    const full = (await list.boundingBox())!.width;
    expect(full).toBeGreaterThan(700);
    await studio.posts.open('Cafe 26');
    // The list moves to a column, and the post has the other side.
    await expect
      // While the page changes, the list is not in the document for a moment.
      .poll(async () => (await list.boundingBox())?.width ?? full)
      .toBeLessThan(full / 2);

    await expect.poll(() => studio.post.isReview()).toBe(true);
    expect(await studio.post.heading()).toBe('Cafe 26');
    expect(await studio.posts.shows(), 'the list stays').toBe(true);
    expect(await studio.posts.chosen()).toMatch(/^Cafe 26 /);
    expect((await studio.rail.names())[0]).toBe('Menu');
  });

  test('Given the full list, When I choose a post and then a different post, Then the first is a push and the second is a swap, and no placeholder page shows', async ({
    page,
    studio,
  }) => {
    await openStudio(page, OPEN_DUO);
    await watchMotion(page);
    await studio.posts.open('Cafe 26');
    await expect.poll(() => studio.post.heading()).toBe('Cafe 26');
    await studio.posts.open('Cafe 25');
    await expect.poll(() => studio.post.heading()).toBe('Cafe 25');
    await expect.poll(() => motionSeen(page)).toEqual(['push', 'swap']);
    expect(await placeholderSeen(page)).toBe(false);
  });

  test('Given a post beside the list, When I press Edit, Then the form shows in its place, with a way back to the review', async ({
    page,
    studio,
  }) => {
    await openStudio(page, OPEN_DUO);
    await studio.posts.open('Cafe 26');
    await expect.poll(() => studio.post.isReview()).toBe(true);
    await studio.post.edit();
    await expect.poll(() => studio.post.isForm()).toBe(true);
    expect(await studio.posts.shows(), 'the list stays').toBe(true);
    await studio.post.toReview();
    await expect.poll(() => studio.post.isReview()).toBe(true);
  });

  for (const { page: name, path, field } of [
    { page: 'post', path: '/studio/posts/p26?edit=form', field: 'Caption' },
    { page: 'cafe', path: '/studio/cafes/cafe-2', field: 'Name' },
  ])
    test(`Given a ${name} with a change that is not saved, When I fold the phone and open it, Then the change is still there`, async ({
      page,
    }) => {
      await openStudio(page, OPEN_DUO, path);
      const box = page.getByRole('textbox', { name: field, exact: true });
      await box.fill('Not saved yet');
      await foldTo(page, CLOSED_DUO);
      await expect(page.locator('.studio-split')).toHaveCount(0);
      await expect(box).toHaveValue('Not saved yet');
      await foldTo(page, OPEN_DUO);
      await expect(page.locator('.studio-split')).toHaveCount(1);
      await expect(box).toHaveValue('Not saved yet');
    });

  test('Given the Posts page, When the list is at rest and then scrolls, Then the title stays at the top with full contrast, and the list fades under it only after the scroll', async ({
    page,
  }) => {
    await openStudio(page, OPEN_DUO);
    const read = () =>
      page.evaluate(() => {
        const list = document.querySelector('.studio-split-list')!;
        const head = list.querySelector('[data-jn-page-header]')!;
        return {
          fade: getComputedStyle(list).getPropertyValue('--studio-top-fade'),
          top: Math.round(head.getBoundingClientRect().top),
          shellMask: getComputedStyle(
            document.querySelector('[data-jn-app-shell-main]')!,
          ).maskImage,
        };
      });
    expect(await read()).toEqual({ fade: '1', top: 0, shellMask: 'none' });
    await page
      .locator('.studio-split-list')
      .evaluate((list) => list.scrollTo({ top: 400, behavior: 'instant' }));
    await expect.poll(async () => (await read()).fade).toBe('0.1');
    expect((await read()).top, 'the header stays').toBe(0);
  });

  test('Given the open phone, Then the menu button shows a side panel that opens, and in the menu one that closes', async ({
    page,
  }) => {
    await openStudio(page, OPEN_DUO);
    // The menu can be open from a visit before. The button that shows is in the page (the menu
    // is closed) or in the menu (it is open): its icon says which, and a tap changes it.
    const icons = { opens: 'm14 9 3 3-3 3', closes: 'm16 15-3-3 3-3' };
    const shown = () =>
      page.evaluate(() => {
        const button = [
          ...document.querySelectorAll<HTMLElement>('[data-sidebar="trigger"]'),
        ].find((b) => {
          const box = b.getBoundingClientRect();
          return (
            box.width > 0 &&
            box.left >= 0 &&
            document
              .elementFromPoint(
                box.left + box.width / 2,
                box.top + box.height / 2,
              )
              ?.closest('button') === b
          );
        });
        return {
          d: button?.querySelector('svg path:last-of-type')?.getAttribute('d'),
          x: button ? button.getBoundingClientRect().left + 8 : 0,
          y: button ? button.getBoundingClientRect().top + 8 : 0,
        };
      });
    await expect
      .poll(async () => Object.values(icons).includes((await shown()).d ?? ''))
      .toBe(true);
    const before = await shown();
    await page.mouse.click(before.x, before.y);
    await expect
      .poll(async () => (await shown()).d)
      .toBe(before.d === icons.opens ? icons.closes : icons.opens);
  });
});
