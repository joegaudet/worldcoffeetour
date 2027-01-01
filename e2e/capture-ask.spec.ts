import type { Page } from '@playwright/test';
import { PASSWORD } from './constants';
import { CLOSED_DUO, expect, test } from './duo';
import { RailHarness } from './harnesses/rail.harness';

/** The box of the Skip and Next buttons of Ask, and the bottom of the screen of the capture. */
const footer = (page: Page) =>
  page.evaluate(() => {
    const actions = document.querySelector('[data-testid="ask-actions"]')!;
    const button = actions.querySelector('.capture-actions button')!;
    const screen = Math.round(
      document.querySelector('.capture')!.getBoundingClientRect().bottom,
    );
    return {
      screen,
      bottom: Math.round(actions.getBoundingClientRect().bottom),
      gap: Math.round(screen - button.getBoundingClientRect().bottom),
    };
  });

test.describe('the Ask phase on the closed iPhone Duo', () => {
  test('Given a long question, When I scroll it, Then Skip and Next stay at the bottom with the margin of the Talk buttons', async ({
    browser,
  }) => {
    // A sign-in with the cookie: the token of the test config would replace the Foreman token.
    const context = await browser.newContext({
      extraHTTPHeaders: {},
      baseURL: 'http://localhost:8798',
      permissions: ['camera', 'microphone'],
      viewport: {
        width: CLOSED_DUO.outerWidth,
        height: CLOSED_DUO.outerHeight,
      },
    });
    const page = await context.newPage();
    await page.addInitScript(
      (value) => Object.assign(globalThis, { JOINERY_DEVICE_POSTURE: value }),
      CLOSED_DUO,
    );
    await page.goto('/studio/login');
    await page.fill('[name=username]', 'joe');
    await page.fill('[name=password]', PASSWORD);
    await page.click('button[type=submit]');
    await page.locator('[data-testid="studio-shell"]').waitFor();
    await page.goto('/studio/capture/p4');
    const rail = new RailHarness(page);
    await expect.poll(() => rail.names()).toContain('Talk');
    await rail.tap('Talk');

    // Records what the line of Claude says while Claude works.
    await page.evaluate(() => {
      const seen: string[] = [];
      Object.assign(globalThis, { thinkingSeen: seen });
      new MutationObserver(() => {
        const text = document
          .querySelector('.capture-surface [data-testid="ask-thinking"]')
          ?.textContent?.trim();
        if (text && seen.at(-1) !== text) seen.push(text);
      }).observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    });
    const talk = page.getByRole('button', { name: 'Ask me' });
    await expect(talk).toBeVisible();
    const talkGap = await talk.evaluate((b) =>
      Math.round(innerHeight - b.getBoundingClientRect().bottom),
    );
    await talk.click();
    await expect(
      page.getByRole('heading', { name: 'Is this stop a cafe?' }),
    ).toBeVisible({ timeout: 15_000 });

    // The mic icon is in the centre of its button.
    const off = await page.evaluate(() => {
      const button = document.querySelector(
        '.capture-surface .ask-composer .capture-voice > button',
      )!;
      const box = button.getBoundingClientRect();
      const icon = getComputedStyle(button, '::before');
      const left =
        parseFloat(icon.left) +
        parseFloat(icon.marginLeft) +
        parseFloat(icon.width) / 2;
      const top =
        parseFloat(icon.top) +
        parseFloat(icon.marginTop) +
        parseFloat(icon.height) / 2;
      return [
        Math.round(left - box.width / 2),
        Math.round(top - box.height / 2),
      ];
    });
    expect(off).toEqual([0, 0]);

    const top = await footer(page);
    expect(top.bottom).toBe(top.screen);
    expect(top.gap).toBe(talkGap);

    // An answer of Joe: Claude takes a sip, then the line goes away.
    const field = page.locator('.capture-surface').getByLabel('Type an answer');
    await field.fill('My own room.');
    await field.press('Enter');
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (globalThis as unknown as { thinkingSeen: string[] }).thinkingSeen,
        ),
      )
      .toEqual(['Brewing a question…', 'Taking a sip…']);
    await expect(
      page.locator('.capture-surface [data-testid="ask-thinking"]'),
    ).toHaveCount(0);

    // The line of Claude, and each new line, comes into view above the answer field.
    const inView = () =>
      page.evaluate(() => {
        const surface = document.querySelector('.capture-surface')!;
        const end = surface.querySelector('.ask-end');
        const foot = surface.querySelector('[data-testid="ask-actions"]');
        // What you liked has no log.
        if (!end || !foot) return true;
        return (
          end.getBoundingClientRect().bottom <=
          foot.getBoundingClientRect().top + 1
        );
      });
    await expect.poll(inView).toBe(true);

    await page.mouse.move(200, 200);
    await page.mouse.wheel(0, 3000);
    await expect
      .poll(() =>
        page.evaluate(() => document.querySelector('.capture')!.scrollTop),
      )
      .toBeGreaterThan(0);
    expect(await footer(page)).toEqual(top);

    // After the answer to the third question, What you liked opens with no tap.
    for (const answer of ['The lobby machine.', 'Too hot to hold.']) {
      await expect(field).toBeVisible();
      await expect(
        page.locator('.capture-surface [data-testid="ask-thinking"]'),
      ).toHaveCount(0);
      await field.fill(answer);
      await field.press('Enter');
      await expect.poll(inView).toBe(true);
    }
    await expect(
      page
        .locator('.capture-surface')
        .getByRole('heading', { name: 'What you liked' }),
    ).toBeVisible();
    await context.close();
  });
});
