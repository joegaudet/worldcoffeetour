import type { Page } from '@playwright/test';
import { expect, openPage, signIn, test } from './browser';
import { PASSWORD } from './constants';

/** Opens a studio page as Joe, the owner. */
async function openAsJoe(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await signIn(page, 'joe', PASSWORD);
  await page.getByTestId('studio-shell').waitFor();
}

test.describe('the sign-in of the studio', () => {
  test('Given a studio page and no session, When I sign in, Then that page opens', async ({
    page,
  }) => {
    await page.goto('/studio/calendar');
    await expect(page).toHaveURL(/\/studio\/login\?next=/);
    await signIn(page, 'joe', 'not the password');
    await expect(page.getByRole('alert')).toContainText('not correct');
    await signIn(page, 'joe', PASSWORD);
    await expect(page).toHaveURL(/\/studio\/calendar$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Calendar' }),
    ).toBeVisible();
  });
});

test.describe('the studio on a desktop', () => {
  test('Given the posts, When I filter and search, Then the table has only the posts that match', async ({
    page,
    studio,
  }) => {
    await openAsJoe(page, '/studio');
    expect((await studio.posts.statuses()).map((s) => s.label)).toEqual([
      'All 40',
      'Drafts 14',
      'Published 26',
      'Archived 0',
    ]);
    await studio.posts.pickStatus(/^Drafts/);
    await expect(page).toHaveURL(/status=draft/);
    await studio.posts.search('Cafe 13');
    await expect(
      page.getByRole('link', { name: 'Cafe 13', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Cafe 16', exact: true }),
    ).toBeHidden();
  });

  test('Given a post, When I change its caption and its day and save, Then both stay after a reload', async ({
    page,
    studio,
  }) => {
    await openAsJoe(page, '/studio/posts/p8');
    expect(await studio.post.heading()).toBe('Cafe 8');
    const visited = page.getByLabel('Visited on');
    await expect(visited).toHaveValue('2026-11-08');
    await visited.fill('2026-11-09');
    await studio.post.fill('Caption', 'A new caption from the desktop.');
    await studio.post.clickSave();
    await expect.poll(() => studio.post.message()).toMatch(/saved/i);
    await page.goto(page.url());
    await expect
      .poll(() => studio.post.value('Caption'))
      .toBe('A new caption from the desktop.');
    await expect(visited).toHaveValue('2026-11-09');
  });

  test('Given a change that is not saved, When I unpublish the post, Then the change is saved too', async ({
    page,
    studio,
  }) => {
    await openAsJoe(page, '/studio/posts/p11');
    await studio.post.fill('Caption', 'Written just before the unpublish.');
    await page.getByRole('button', { name: 'Unpublish' }).click();
    await expect(page.getByTestId('post-status')).toHaveText('Draft');
    await page.goto(page.url());
    await expect
      .poll(() => studio.post.value('Caption'))
      .toBe('Written just before the unpublish.');
  });

  test('Given two comments that wait, When I approve one and remove one, Then readers see only the first', async ({
    page,
    studio,
    comments,
  }) => {
    await openAsJoe(page, '/studio/comments');
    await studio.comments.act('Approve', 'Ana');
    await expect.poll(() => studio.comments.status()).toContain('Ana');
    await studio.comments.act('Remove', 'Spam Bot');
    await expect.poll(() => studio.comments.status()).toContain('Spam Bot');

    await openPage(page, '/coffee/2024-01-20-koffee-mameya/');
    await expect
      .poll(() => comments.comments())
      .toEqual(['Go before ten, or you stand in line.']);
  });

  test('Given a suggestion with no order, Then its line has only the city', async ({
    page,
    studio,
  }) => {
    await openAsJoe(page, '/studio/comments');
    await studio.comments.openTab(/^Suggestions/);
    const items = await studio.comments.items();
    expect(items.some((i) => i.includes('Porto ·'))).toBe(false);
    expect(items.some((i) => i.includes('Porto'))).toBe(true);
  });

  test('Given the users, When I add a moderator, Then the moderator sees only the comments', async ({
    page,
    browser,
    studio,
  }) => {
    await openAsJoe(page, '/studio/users');
    await studio.users.add({
      username: 'mika',
      name: 'Mika',
      role: 'moderator',
      password: 'a long password for mika',
    });
    await expect
      .poll(() => studio.users.users())
      .toEqual(['joe owner', 'mika moderator']);

    const other = await browser.newContext();
    const theirs = await other.newPage();
    await theirs.goto('/studio');
    await signIn(theirs, 'mika', 'a long password for mika');
    await expect(theirs).toHaveURL(/\/studio\/comments$/);
    const nav = theirs.getByTestId('studio-nav');
    await expect(nav.getByRole('link', { name: /^Comments/ })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Posts' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Users' })).toHaveCount(0);
    await other.close();
  });

  test('Given the calendar, When I open a day, Then its posts show and open', async ({
    page,
    studio,
  }) => {
    await openAsJoe(page, '/studio/calendar?month=2026-11');
    expect(await studio.calendar.month()).toBe('November 2026');
    await page.getByTestId('calendar-busy-day').first().click();
    const post = page.getByTestId('calendar-day-posts').getByRole('link');
    await post.first().click();
    await expect(page).toHaveURL(/\/studio\/posts\/p\d+$/);
  });
});
