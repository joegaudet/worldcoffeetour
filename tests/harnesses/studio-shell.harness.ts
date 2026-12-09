import {
  ComponentHarness,
  createQuery,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from './host';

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

    /** The buttons in the rail of the iPhone Duo outer screen (Joinery's shell toolbar), by name. Empty without a rail. */
    async rail(): Promise<string[]> {
      const rail = role('complementary', { name: 'Toolbar' });
      const names: string[] = [];
      if (await this.#q(rail).isAbsent()) return names;
      for (const b of await this.#q(role('button'), [rail]).all())
        names.push(
          ((await b.attribute('aria-label')) ?? (await b.text()))
            .replace(/\s+/g, ' ')
            .trim(),
        );
      return names;
    }

    /** The text of the readout of `?rail=debug`, or null when it is not shown. */
    async railDebug(): Promise<string | null> {
      const readout = this.#q(testId('studio-rail-debug'));
      if (await readout.isAbsent()) return null;
      return (await readout.text()).replace(/\s+/g, ' ').trim();
    }

    /** The text of the page in the shell. */
    async page(): Promise<string> {
      return (await this.#q(testId('studio-page')).text()).trim();
    }
  },
);
export type StudioShellHarness = InstanceType<typeof StudioShellHarness>;
