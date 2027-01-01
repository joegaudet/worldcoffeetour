import type { Locator } from '@playwright/test';
import { PASSWORD, TOLD } from './constants';
import { expect, test } from './duo';

// The interview from the first question to the check before the publish, on a desktop: the page
// has its own buttons there, with no strip.
test('Given a draft with a voice take, When I answer Claude, take the copy and direct it, Then Post has the last version', async ({
  browser,
}) => {
  // A sign-in with the cookie: the token of the test config would replace the Foreman token.
  const context = await browser.newContext({
    extraHTTPHeaders: {},
    baseURL: 'http://localhost:8798',
    permissions: ['camera', 'microphone'],
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.goto('/studio/login');
  await page.fill('[name=username]', 'joe');
  await page.fill('[name=password]', PASSWORD);
  await page.click('button[type=submit]');
  await page.locator('[data-testid="studio-shell"]').waitFor();
  await page.goto(`/studio/capture/${TOLD}`);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('radio', { name: /^4/ }).click();
  await page.getByRole('button', { name: 'Ask me' }).click();

  const log = page.getByTestId('ask-log');
  await expect(
    page.getByRole('heading', { name: 'Is this stop a cafe?' }),
  ).toBeVisible({ timeout: 15_000 });
  // The tabs of the phases are on one line: some are buttons, and some are text.
  // One read for all: the page can replace a tab between two reads.
  await expect
    .poll(() =>
      page
        .locator('.capture-phase')
        .evaluateAll(
          (tabs) =>
            new Set(tabs.map((tab) => tab.getBoundingClientRect().top)).size,
        ),
    )
    .toBe(1);
  // The log is as wide as the answer field: the chat of Foreman must not put it in a column.
  const width = async (locator: Locator) =>
    Math.round((await locator.boundingBox())!.width);
  expect(await width(log)).toBe(await width(page.getByTestId('open-mic')));
  await page.getByRole('button', { name: 'My own room, not a cafe' }).click();
  await expect(
    page.getByRole('heading', { name: 'Who made the coffee?' }),
  ).toBeVisible();
  await expect(log).toContainText('My own room, not a cafe');
  const field = page.getByLabel('Type an answer');
  await field.fill('The owner made it.');
  await field.press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Would you go back?' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Yes', exact: true }).click();

  // What Joe said or tapped, and nothing more.
  const liked = page.getByTestId('capture-liked');
  await expect(liked.getByRole('listitem')).toHaveCount(3);
  await page.getByRole('button', { name: 'Drop Yes' }).click();
  await expect(liked.getByRole('listitem')).toHaveCount(2);
  await page
    .getByRole('button', { name: 'Suggest a caption and story' })
    .click();

  const caption = page.getByLabel('Caption', { exact: true });
  const story = page.getByLabel('Story', { exact: true });
  await expect(caption).toHaveValue('I had the pour over and it was sweet.');
  // The dropped like is not in the copy.
  await expect(story).toHaveValue('My own room, not a cafe The owner made it.');

  await page.getByRole('button', { name: 'Give direction' }).click();
  await page.locator('.capture-quick-button').first().click();
  await expect(caption).toHaveValue('Sweet pour over.');
  await expect(page.getByText('Version 2')).toBeVisible();
  await page.getByRole('button', { name: 'Use this' }).click();
  await expect(page.getByTestId('ig-preview')).toContainText(
    'Sweet pour over.',
  );
  await context.close();
});
