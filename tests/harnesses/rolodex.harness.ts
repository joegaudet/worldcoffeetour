import { ComponentHarness, createQuery, role } from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from './host';

/** The stop rolodex (components/rolodex.gts): a drum of stop cards with one card in front. */
export const RolodexHarness = host(
  role('group', { name: 'Stops' }),
  class RolodexHarness extends ComponentHarness {
    #q(selector: Selector): Query {
      return createQuery(this._env, this._scope, selector);
    }
    // The cards behind the front one are inert, so only the front card has a link role.
    #front(): Query {
      return this.#q(role('link'));
    }

    /** The name of the front card's link: "Open <title>, <city>", or "Start the tour". */
    async front(): Promise<string | null> {
      return this.#front().attribute('aria-label');
    }

    /** "3 / 71": the place of the front card. */
    async position(): Promise<string> {
      return this.#q(role('status')).text();
    }

    async next(): Promise<void> {
      await this.#q(role('button', { name: 'Next stop' })).click();
    }

    async previous(): Promise<void> {
      await this.#q(role('button', { name: 'Previous stop' })).click();
    }

    /** A tap on the front card. */
    async open(): Promise<void> {
      await this.#front().click();
    }

    /** The buttons that cannot move further are off. */
    async enabledButtons(): Promise<string[]> {
      const out: string[] = [];
      for (const name of ['Previous stop', 'Next stop'])
        if (await this.#q(role('button', { name })).isEnabled()) out.push(name);
      return out;
    }
  },
);
export type RolodexHarness = InstanceType<typeof RolodexHarness>;
