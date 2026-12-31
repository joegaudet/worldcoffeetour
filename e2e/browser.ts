import { test as base, type Page } from '@playwright/test';
import { pw } from '@harnessed-ts/playwright';
import { RolodexHarness } from '../tests/harnesses/rolodex.harness';
import { SiteMenuHarness } from '../tests/harnesses/site-menu.harness';
import { StopCommentsHarness } from '../tests/harnesses/stop-comments.harness';
import { TourDockHarness } from '../tests/harnesses/tour-dock.harness';
import { StudioCalendarHarness } from '../tests/harnesses/studio-calendar.harness';
import { StudioCommentsHarness } from '../tests/harnesses/studio-comments.harness';
import { StudioPostHarness } from '../tests/harnesses/studio-post.harness';
import { StudioPostsHarness } from '../tests/harnesses/studio-posts.harness';
import { StudioUsersHarness } from '../tests/harnesses/studio-users.harness';

const EMPTY_MAP = { version: 8, sources: {}, layers: [] };

/** The tests use no network: an empty map, the fonts of the system, and one photo for all posts. */
export async function stayLocal(page: Page): Promise<void> {
  await page.route(/basemaps\.cartocdn\.com/, (route) =>
    route.fulfill({ json: EMPTY_MAP }),
  );
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) =>
    route.fulfill({ contentType: 'text/css', body: '' }),
  );
  await page.route('https://blob.example/**', (route) =>
    route.fulfill({ path: 'public/og.png' }),
  );
}

/** Opens a reader page, and waits until the browser app has taken over the HTML of the server. */
export async function openPage(page: Page, path: string): Promise<void> {
  await page.goto(path);
  // Only the browser app renders the palette (ClientOnly).
  await page.locator('.site-palette').waitFor({ state: 'attached' });
}

/** Signs in with the form of the studio. */
export async function signIn(
  page: Page,
  username: string,
  password: string,
): Promise<void> {
  await page.getByLabel('User name').fill(username);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

interface Fixtures {
  /** The errors of the page: an exception, or a console error. */
  errors: string[];
  deck: RolodexHarness;
  dock: TourDockHarness;
  menu: SiteMenuHarness;
  comments: StopCommentsHarness;
  studio: {
    posts: StudioPostsHarness;
    post: StudioPostHarness;
    comments: StudioCommentsHarness;
    calendar: StudioCalendarHarness;
    users: StudioUsersHarness;
  };
}

type Fixture = Parameters<typeof base.extend<Fixtures>>[0];

/** Fails a test when its page logs an error. */
const errors: Fixture['errors'] = [
  async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      // A page that answers 404 logs its own status: the test of that page checks it.
      if (message.type() === 'error' && !/status of 40\d/.test(message.text()))
        errors.push(message.text());
    });
    await use(errors);
    if (errors.length)
      throw new Error(`The page has errors:\n${errors.join('\n')}`);
  },
  { auto: true },
];

const fixtures: Fixture = {
  page: async ({ page }, use) => {
    await stayLocal(page);
    await use(page);
  },
  errors,
  deck: ({ page }, use) => use(new RolodexHarness(pw(page))),
  dock: ({ page }, use) => use(new TourDockHarness(pw(page))),
  menu: ({ page }, use) => use(new SiteMenuHarness(pw(page))),
  comments: ({ page }, use) => use(new StopCommentsHarness(pw(page))),
  studio: ({ page }, use) =>
    use({
      posts: new StudioPostsHarness(pw(page)),
      post: new StudioPostHarness(pw(page)),
      comments: new StudioCommentsHarness(pw(page)),
      calendar: new StudioCalendarHarness(pw(page)),
      users: new StudioUsersHarness(pw(page)),
    }),
};
export const test = base.extend<Fixtures>(fixtures);
export { expect } from '@playwright/test';
