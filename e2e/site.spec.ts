import { expect, openPage, test } from './browser';

const GLITCH = '/coffee/2024-01-18-glitch-coffee/';

test.describe('the tour', () => {
  test('Given the home page, Then the deck has each stop, and no stop is chosen', async ({
    page,
    deck,
  }) => {
    await openPage(page, '/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await deck.position()).toBe('6 stops');
    expect(await deck.front()).toBe('Start the tour at Glitch Coffee, Tokyo');
  });

  test('Given the home page, When I press J and K, Then the deck moves and the URL keeps the stop', async ({
    page,
    deck,
  }) => {
    await openPage(page, '/');
    await page.keyboard.press('j');
    await page.keyboard.press('j');
    await expect.poll(() => deck.position()).toBe('2 / 6');
    await expect(page).toHaveURL(/at=2024-01-20-koffee-mameya/);
    await page.keyboard.press('k');
    await expect.poll(() => deck.position()).toBe('1 / 6');
    expect(await deck.enabledButtons()).toEqual(['Next stop']);
  });

  test('Given a link with a stop, When the page opens, Then the deck is at that stop', async ({
    page,
    deck,
  }) => {
    await openPage(page, '/?at=2025-05-03-fabrica');
    await expect.poll(() => deck.position()).toBe('3 / 6');
    expect(await deck.front()).toBe('Open Fábrica, Lisbon');
  });

  test('Given a stop on the deck, When I open it and go back, Then the deck is at the same stop', async ({
    page,
    deck,
  }) => {
    await openPage(page, '/');
    await deck.next();
    await deck.next();
    await expect.poll(() => deck.position()).toBe('2 / 6');
    await deck.open();
    await expect(page).toHaveURL(/\/coffee\/2024-01-20-koffee-mameya/);
    const title = page.getByRole('heading', { level: 1 });
    await expect(title).toHaveText('Koffee Mameya');
    // The focus goes to the heading of the new page.
    await expect(title).toBeFocused();
    await page.getByRole('link', { name: /Back to the globe/ }).click();
    await expect.poll(() => deck.position()).toBe('2 / 6');
  });

  test('Given the dock, When I choose a region and then a city, Then the deck has only their stops', async ({
    page,
    deck,
    dock,
  }) => {
    await openPage(page, '/');
    expect(await dock.chips()).toEqual([
      'Everywhere 6',
      'North America 2',
      'Europe 2',
      'Asia 2',
    ]);
    await page.getByRole('link', { name: 'Asia 2' }).click();
    await expect(page).toHaveURL(/\/region\/asia/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Asia');
    expect(await deck.position()).toBe('2 stops');
    await page.getByRole('link', { name: 'Tokyo 2' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tokyo');
  });

  test('Given the timeline, When I pick a month, Then the deck goes to its stop, and the mode stays after a reload', async ({
    page,
    deck,
    dock,
  }) => {
    await openPage(page, '/');
    await dock.switchTo('Timeline');
    await dock.pickMonth('May 2025');
    await expect.poll(() => deck.position()).toBe('3 / 6');
    expect(await dock.currentMonth()).toBe('2025-05');
    await page.goto(page.url());
    await expect.poll(() => dock.mode()).toBe('Timeline');
  });
});

test.describe('a stop', () => {
  test('Given a stop with a story, Then the page has the story, the place, the trip and the Instagram link', async ({
    page,
  }) => {
    await openPage(page, GLITCH);
    const sheet = page.getByRole('article', { name: 'Glitch Coffee' });
    await expect(sheet.getByRole('heading', { name: 'The cup' })).toBeVisible();
    await expect(
      sheet.getByRole('link', { name: 'Tokyo' }).first(),
    ).toHaveAttribute('href', '/city/tokyo-japan');
    await expect(
      sheet.getByRole('link', { name: 'Tokyo · Jan 2024' }),
    ).toHaveAttribute('href', '/trip/tokyo-2024-01');
    await expect(
      sheet.getByRole('link', { name: /Instagram/ }),
    ).toHaveAttribute('href', 'https://www.instagram.com/p/glitch/');
  });

  test('Given the trip of a stop, When I open it, Then the deck has the stops of the trip', async ({
    page,
    deck,
  }) => {
    await openPage(page, GLITCH);
    await page.getByRole('link', { name: 'Tokyo · Jan 2024' }).click();
    await expect(page).toHaveURL(/\/trip\/tokyo-2024-01/);
    expect(await deck.position()).toBe('2 stops');
  });

  test('Given an old link with no slash at the end, When I open it, Then the stop shows', async ({
    page,
  }) => {
    await openPage(page, GLITCH.slice(0, -1));
    await expect(page).toHaveURL(new RegExp(`${GLITCH}$`));
    await expect(page).toHaveTitle(/Glitch Coffee/);
  });

  test('Given a stop, When a link preview reads it, Then the preview is about that stop', async ({
    request,
  }) => {
    const html = await (await request.get(GLITCH)).text();
    expect(html).toContain('<meta property="og:title" content="Glitch Coffee');
    expect(html).toContain('A pour over that tastes of blueberries.');
  });

  for (const path of [
    '/coffee/nowhere/',
    '/city/nowhere',
    '/no/such/page',
    '/%E0%A4%A',
  ])
    test(`Given ${path}, Then the answer is 404, with a way back`, async ({
      page,
    }) => {
      const answer = await page.goto(path);
      expect(answer!.status()).toBe(404);
      await expect(
        page.getByRole('link', { name: 'Back to the tour' }),
      ).toBeVisible();
    });
});

test.describe('the comments of a stop', () => {
  test('Given a stop with an approved comment, Then the comment shows', async ({
    page,
    comments,
  }) => {
    await openPage(page, GLITCH);
    await expect
      .poll(() => comments.comments())
      .toEqual(['The staff let me smell each bean.']);
  });

  test('Given an empty form, When I post it, Then each field says what it needs', async ({
    page,
    comments,
  }) => {
    await openPage(page, GLITCH);
    await comments.post();
    expect(await comments.invalidFields()).toEqual(['name', 'body']);
    await expect(page.getByLabel('Your name')).toBeFocused();
  });

  test('Given a comment, When I post it, Then it waits for Joe, and other readers do not see it', async ({
    page,
    browser,
    comments,
  }) => {
    await openPage(page, '/coffee/2026-07-01-pilot/');
    await comments.write('Sam', 'The cortado is the order here.');
    await comments.post();
    await expect
      .poll(() => comments.waiting())
      .toEqual(['The cortado is the order here.']);
    expect(await comments.draft()).toBe('');

    const answer = await page.request.get('/api/comments/2026-07-01-pilot');
    expect(await answer.json()).toEqual({ comments: [] });
    expect(browser.isConnected()).toBe(true);
  });

  test('Given a comment that waits, When I go to a different stop, Then the comment does not show there', async ({
    page,
    comments,
  }) => {
    await openPage(page, '/coffee/2026-07-04-sam-james/');
    await comments.write('Sam', 'Only for this stop.');
    await comments.post();
    await expect.poll(() => comments.waiting()).toHaveLength(1);
    await page.keyboard.press('/');
    await page.getByPlaceholder(/^Search cafes/).fill('Glitch');
    await expect(
      page.getByRole('option', { name: /Glitch Coffee/ }),
    ).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Glitch Coffee' }),
    ).toBeVisible();
    await expect
      .poll(() => comments.comments())
      .toEqual(['The staff let me smell each bean.']);
  });

  test('Given a comment that I did not post, When I reload the page, Then the text is still there', async ({
    page,
    comments,
  }) => {
    await openPage(page, '/coffee/2026-07-04-sam-james/');
    await comments.write('Sam', 'Half a thought');
    await page.goto(page.url());
    await expect.poll(() => comments.draft()).toBe('Half a thought');
  });
});

test.describe('the search and the theme', () => {
  test('Given any page, When I press / and search a cafe, Then Enter opens it', async ({
    page,
  }) => {
    await openPage(page, '/about');
    await page.keyboard.press('/');
    const field = page.getByPlaceholder('Search cafes, cities, notes…');
    await field.fill('Mameya');
    await expect(
      page.getByRole('option', { name: /Koffee Mameya/ }),
    ).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/koffee-mameya/);
  });

  test('Given the dark theme, When I switch it, Then the light theme stays after a reload', async ({
    page,
  }) => {
    await openPage(page, '/about');
    const theme = () => page.locator('html').getAttribute('data-theme');
    expect(await theme()).toBe('dark');
    await page.getByRole('button', { name: 'Switch to light mode' }).click();
    expect(await theme()).toBe('light');
    await page.goto(page.url());
    expect(await theme()).toBe('light');
  });

  test('Given the About page, Then it counts the stops, the cities and the countries', async ({
    page,
  }) => {
    await openPage(page, '/about');
    await expect(page.getByTestId('about-page')).toContainText(
      /6\s+stops\s+in\s+3\s+cities and\s+3\s+countries/,
    );
  });
});
