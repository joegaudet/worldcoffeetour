import { CLOSED_DUO, expect, openStudio, test } from './duo';

test.describe('the Talk step of a capture on the closed iPhone Duo', () => {
  test('Given a new capture, When I go to Talk, Then the rail has Back and the steps, and the red ball of the page records', async ({
    page,
    studio,
  }) => {
    await openStudio(page, CLOSED_DUO);
    await studio.rail.tap('New at a cafe');
    await expect(page).toHaveURL(/\/studio\/capture\//);
    await expect.poll(() => studio.rail.names()).toContain('Take photo');

    await studio.rail.tap('Talk');
    await expect.poll(() => studio.capture.step()).toBe('Rate and tell');
    expect(await studio.rail.names()).toEqual([
      'Back',
      'Shoot',
      'Talk',
      'Post',
    ]);
    expect(await studio.rail.inStripAndOnTop()).toBe(true);
    await expect.poll(() => studio.capture.ballShows()).toBe(true);

    await studio.capture.pressBall();
    await expect.poll(() => studio.capture.records()).toBe(true);
    await expect
      .poll(() =>
        page
          .locator('.capture-mic')
          .evaluate((ball) => getComputedStyle(ball).animationName),
      )
      .toBe('capture-throb');
    // A click of Playwright waits for a control that does not move: stop the throb first.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await studio.capture.pressBall();
    await expect.poll(() => studio.capture.records()).toBe(false);
  });
});
