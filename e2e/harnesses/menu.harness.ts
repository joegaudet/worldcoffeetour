import { ComponentHarness, createQuery, testId } from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from '../../tests/harnesses/host';

const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

/** The menu of the studio on the iPhone Duo (studio/studio-shell.gts). */
export const MenuHarness = host(
  testId('studio-shell'),
  class MenuHarness extends ComponentHarness {
    #q(selector: Selector): Query {
      return createQuery(this._env, this._scope, selector);
    }

    /** Whether the menu is open: its rows show. */
    async isOpen(): Promise<boolean> {
      const rows = this.#q(testId('studio-menu-row'));
      return (await rows.count()) > 0 && (await rows.first().isVisible());
    }

    /** The name at the top of the menu. */
    async name(): Promise<string> {
      return clean(await this.#q(testId('studio-menu-name')).text());
    }

    /** The name and the role of the user, at the top of the menu. */
    async user(): Promise<string> {
      return clean(await this.#q(testId('studio-user-name')).text());
    }

    /** The rows of the menu, by name, in order. */
    async rows(): Promise<string[]> {
      return (await this.#q(testId('studio-menu-row')).texts()).map(clean);
    }
  },
);
export type MenuHarness = InstanceType<typeof MenuHarness>;
