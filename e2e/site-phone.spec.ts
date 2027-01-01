import { expect, openPage, test } from './browser';

/** The pages of Safari: an iPhone, and the iPhone Duo closed and open (measured in duo-lab). */
const SCREENS = {
  'an iPhone': { width: 390, height: 664 },
  'the closed iPhone Duo': { width: 382, height: 580 },
  'the open iPhone Duo': { width: 951, height: 537 },
};

for (const [name, size] of Object.entries(SCREENS))
  test.describe(`the reader pages on ${name}`, () => {
    test.use({ viewport: size });

    for (const path of [
      '/',
      '/region/europe',
      '/coffee/2025-05-05-the-longest-name/',
      '/about',
    ])
      test(`Given ${path}, Then nothing is wider than the page`, async ({
        page,
      }) => {
        await openPage(page, path);
        const wide = await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        );
        expect(wide).toBeLessThanOrEqual(0);
        await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
      });

    test('Given the home page, Then the deck does not cover the intro or the dock', async ({
      page,
    }) => {
      await openPage(page, '/');
      const box = async (selector: string) =>
        (await page.locator(selector).boundingBox())!;
      const intro = await box('.globe-intro');
      const deck = await box('.rolodex');
      const dock = await box('.dock');
      expect(intro.y + intro.height).toBeLessThanOrEqual(deck.y);
      expect(deck.y + deck.height).toBeLessThanOrEqual(dock.y);
    });
  });

test.describe('the menu on an iPhone', () => {
  test.use({ viewport: SCREENS['an iPhone'] });

  test('Given the menu, When I choose About, Then the page shows and the menu closes', async ({
    page,
    menu,
  }) => {
    await openPage(page, '/');
    await menu.toggle();
    expect(await menu.items()).toEqual([
      'Tour',
      'About',
      'Suggest a cafe',
      'Instagram ↗',
      'Light mode',
    ]);
    await menu.choose('About');
    await expect(page).toHaveURL(/\/about$/);
    expect(await menu.isOpen()).toBe(false);
  });

  test('Given the menu, When I press Escape, Then it closes', async ({
    page,
    menu,
  }) => {
    await openPage(page, '/');
    await menu.toggle();
    await menu.escape();
    expect(await menu.isOpen()).toBe(false);
  });

  test('Given Suggest a cafe, When I give a name, a city and an order, Then the site says thanks', async ({
    page,
    menu,
  }) => {
    await openPage(page, '/');
    await menu.toggle();
    await menu.choose('Suggest a cafe');
    const field = page.getByRole('dialog').getByRole('combobox');
    await expect(field).toHaveAttribute('placeholder', 'The name of the cafe');
    for (const answer of ['Hatch', 'Toronto', 'A cortado']) {
      await field.fill(answer);
      await expect(
        page.getByRole('option', { name: `Use “${answer}”` }),
      ).toBeVisible();
      await page.keyboard.press('Enter');
    }
    await expect(page.locator('.notice')).toContainText('Hatch');
  });
});
