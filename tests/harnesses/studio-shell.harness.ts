import {
  ComponentHarness,
  createQuery,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from './host';
import { pressRail, pressRailTab, railChosen, railNames } from './rail';

/** The frame of the studio (studio/studio-shell.gts): the Joinery sidebar and the page. */
export const StudioShellHarness = host(
  testId('studio-shell'),
  class StudioShellHarness extends ComponentHarness {
    #q(selector: Selector, scope: Selector[] = []): Query {
      return createQuery(this._env, [...this._scope, ...scope], selector);
    }

    /** The labels of the navigation groups. */
    async groups(): Promise<string[]> {
      return this.#q(testId('studio-nav-group')).map(async (g) =>
        (await g.text()).trim(),
      );
    }

    /** The navigation links, as "Label" or "Label badge". */
    async links(): Promise<string[]> {
      return this.#q(role('link'), [testId('studio-nav')]).map(async (l) =>
        (await l.text()).replace(/\s+/g, ' ').trim(),
      );
    }

    /** The link of the page that shows (aria-current="page"). */
    async current(): Promise<string | null> {
      for (const l of await this.#q(role('link'), [testId('studio-nav')]).all())
        if ((await l.attribute('aria-current')) === 'page')
          return (await l.text()).replace(/\s+/g, ' ').trim();
      return null;
    }

    /** The name and role on the user button in the sidebar footer. */
    async user(): Promise<string> {
      return (await this.#q(testId('studio-user-name')).text())
        .replace(/\s+/g, ' ')
        .trim();
    }

    /** Opens the user menu and gives its items. */
    async openUserMenu(): Promise<string[]> {
      await this.#q(testId('studio-user')).click();
      return createQuery(this._env, [], role('menuitem')).map(async (i) =>
        (await i.text()).replace(/\s+/g, ' ').trim(),
      );
    }

    /** Where the sign-out form sends its POST. */
    async signOutAction(): Promise<string | null> {
      return this.#q(testId('studio-signout')).attribute('action');
    }

    /** The wordmark in the top bar. */
    async brand(): Promise<string> {
      return (await this.#q(testId('studio-brand')).text())
        .replace(/\s+/g, ' ')
        .trim();
    }

    /** The breadcrumbs in the top bar: empty when the page has none. */
    async crumbs(): Promise<string[]> {
      return (
        await this.#q(role('listitem'), [testId('studio-topbar')]).texts()
      ).map((t) => t.trim());
    }

    /** The buttons and the tabs that the rail of the iPhone Duo shows, by name. Empty without a rail. */
    rail(): Promise<string[]> {
      return Promise.resolve(railNames());
    }

    /** The section tab that is chosen in the rail, or null. */
    railSection(): Promise<string | null> {
      return Promise.resolve(railChosen());
    }

    /** Presses a section tab of the rail. */
    async goToSection(name: string): Promise<void> {
      await pressRailTab(name);
    }

    /** Presses the camera main action of the rail. */
    async newCapture(): Promise<void> {
      await pressRail('New at a cafe');
    }

    /** Opens the menu with the menu button of the rail. */
    async openMenu(): Promise<void> {
      await pressRail('Menu');
    }

    /** Presses the Back button of the rail. */
    async back(name: string): Promise<void> {
      await pressRail(name);
    }

    /** The rows of the menu on the iPhone Duo: its links and its buttons, by name, in order. */
    async menuRows(): Promise<string[]> {
      return this.#q(testId('studio-menu-row')).map(async (row) =>
        (await row.text()).replace(/\s+/g, ' ').trim(),
      );
    }

    /** The name at the top of the menu. */
    async menuName(): Promise<string> {
      return (await this.#q(testId('studio-menu-name')).text()).trim();
    }

    /** Whether the menu has its own button to close it (not on the closed Duo: the rail has it). */
    async menuHasClose(): Promise<boolean> {
      return (
        (await this.#q(role('button', { name: 'Close the menu' })).count()) > 0
      );
    }

    /** Presses "Check Instagram" in the menu. */
    async checkInstagram(): Promise<void> {
      await this.#q(role('button', { name: 'Check Instagram' })).click();
    }

    /** What the menu says after "Check Instagram". */
    async menuMessage(): Promise<string> {
      return (await this.#q(testId('studio-menu-message')).text()).trim();
    }

    /** Whether the menu button of the rail has the dock icon (lucide `Dock` has a `rect`). */
    menuIsDock(): Promise<boolean> {
      return Promise.resolve(
        Boolean(
          document.querySelector(
            '[data-jn-shell-toolbar] [data-jn-shell-toolbar-inner] [data-slot="sidebar-trigger"] svg rect',
          ),
        ),
      );
    }

    /** The camera buttons and the section tabs in the whole shell: none on a desktop. */
    async mainControls(): Promise<number> {
      return (
        (await this.#q(role('button', { name: 'New at a cafe' })).count()) +
        (await this.#q(role('tab')).count())
      );
    }

    /** Where the controls of the shell are: "rail", "floating" or "bar". */
    async chrome(): Promise<string | null> {
      return createQuery(this._env, [], testId('studio-shell')).attribute(
        'data-chrome',
      );
    }

    /** The text of the page in the shell. */
    async page(): Promise<string> {
      return (await this.#q(testId('studio-page')).text()).trim();
    }
  },
);
export type StudioShellHarness = InstanceType<typeof StudioShellHarness>;
