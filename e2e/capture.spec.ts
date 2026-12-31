import { CLOSED_DUO, expect, openStudio, test } from './duo';

test.describe('the steps of a capture on the closed iPhone Duo', () => {
  test('Given a new capture with no photo, When I tap Talk, Then it stays at Shoot and says what Talk needs', async ({
    page,
    studio,
  }) => {
    await openStudio(page, CLOSED_DUO);
    await studio.rail.tap('New at a cafe');
    await expect(page).toHaveURL(/\/studio\/capture\//);
    await expect.poll(() => studio.rail.names()).toContain('Take photo');
    expect(await studio.rail.locked()).toEqual(['Talk', 'Post']);

    await studio.rail.tap('Talk');
    await expect
      .poll(() => studio.capture.lockNote())
      .toBe('Take a photo or a clip first.');
    expect(await studio.capture.step()).toBe('Shoot');
  });

  test('Given a capture with one photo, When I go to Talk, Then the rail has Back and the steps, and the red ball of the page records', async ({
    page,
    studio,
  }) => {
    await openStudio(page, CLOSED_DUO, '/studio/capture/p1');
    await expect.poll(() => studio.rail.names()).toContain('Take photo');
    expect(await studio.rail.locked()).toEqual(['Post']);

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
          .locator('.capture-mic[aria-label="Stop the recording"]')
          .evaluate((ball) => getComputedStyle(ball).animationName),
      )
      .toBe('capture-throb');
    // A click of Playwright waits for a control that does not move: stop the throb first.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await studio.capture.pressBall();
    await expect.poll(() => studio.capture.records()).toBe(false);

    await studio.rail.tap('Post');
    await expect
      .poll(() => studio.capture.lockNote())
      .toContain('To post, add');
    expect(await studio.capture.step()).toBe('Rate and tell');
  });

  test('Given the capture, When I tap Back, Then its controls go out of the rail before the posts show', async ({
    page,
    studio,
  }) => {
    await openStudio(page, CLOSED_DUO, '/studio/capture/p1');
    await expect.poll(() => studio.rail.names()).toContain('Take photo');
    await studio.rail.tap('Back');
    // The capture is still the page for a moment: its surface closes first.
    expect(page.url()).toContain('/studio/capture/p1');
    await expect(page).toHaveURL(/\/studio$/);
    await expect.poll(() => studio.rail.names()).toContain('Menu');
  });
});
