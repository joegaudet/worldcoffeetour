import { test as base, type Page } from '@playwright/test';
import { pw } from '@harnessed-ts/playwright';
import { RailHarness } from './harnesses/rail.harness';
import { PostsHarness } from './harnesses/posts.harness';
import { PostHarness } from './harnesses/post.harness';
import { MenuHarness } from './harnesses/menu.harness';
import { CaptureHarness } from './harnesses/capture.harness';
import { CafesHarness } from './harnesses/cafes.harness';

/** What `devicePosture()` of Joinery reads in a test (`globalThis.JOINERY_DEVICE_POSTURE`). */
export interface Posture {
  installed: boolean;
  outerWidth: number;
  outerHeight: number;
  innerWidth: number;
  innerHeight: number;
  screenWidth: number;
  screenHeight: number;
  angle: number;
  finePointer: boolean;
}

/** The installed app on the closed iPhone Duo, in portrait: the page is 84 px narrower. */
export const CLOSED_DUO: Posture = {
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

/** The installed app on the open iPhone Duo, in landscape: the strip is at the side. */
export const OPEN_DUO: Posture = {
  ...CLOSED_DUO,
  outerWidth: 951,
  outerHeight: 669,
  innerWidth: 867,
  innerHeight: 669,
  screenWidth: 951,
  screenHeight: 669,
};

/** The installed app on a phone with no strip. */
export const PHONE: Posture = {
  ...CLOSED_DUO,
  outerWidth: 390,
  outerHeight: 844,
  innerWidth: 390,
  innerHeight: 844,
  screenWidth: 390,
  screenHeight: 844,
};

/** Opens the studio as the installed app on a device. */
export async function openStudio(
  page: Page,
  posture: Posture,
  path = '/studio',
): Promise<void> {
  await page.setViewportSize({
    width: posture.outerWidth,
    height: posture.outerHeight,
  });
  await page.addInitScript(
    (value) => Object.assign(globalThis, { JOINERY_DEVICE_POSTURE: value }),
    posture,
  );
  await page.goto(path);
  await page.locator('[data-testid="studio-shell"]').waitFor();
}

/** Opens or folds the device while the studio shows. */
export async function foldTo(page: Page, posture: Posture): Promise<void> {
  await page.evaluate(
    (value) => Object.assign(globalThis, { JOINERY_DEVICE_POSTURE: value }),
    posture,
  );
  // Joinery reads the posture again on this resize.
  await page.setViewportSize({
    width: posture.outerWidth,
    height: posture.outerHeight,
  });
}

interface Studio {
  rail: RailHarness;
  posts: PostsHarness;
  post: PostHarness;
  menu: MenuHarness;
  capture: CaptureHarness;
  cafes: CafesHarness;
}

/** The harnesses of the studio, on the page of the test. */
export const test = base.extend<{ studio: Studio }>({
  studio: async ({ page }, use) => {
    await use({
      rail: new RailHarness(page),
      posts: new PostsHarness(pw(page)),
      post: new PostHarness(pw(page)),
      menu: new MenuHarness(pw(page)),
      capture: new CaptureHarness(pw(page)),
      cafes: new CafesHarness(pw(page)),
    });
  },
});
export { expect } from '@playwright/test';
