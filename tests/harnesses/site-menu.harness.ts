import {
  ComponentHarness,
  createQuery,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from './host';

const ITEM = testId('site-menu-item');

/** The menu of the header on narrow screens (components/site-menu.gts). */
export const SiteMenuHarness = host(
  testId('site-menu'),
  class SiteMenuHarness extends ComponentHarness {
    #q(selector: Selector): Query {
      return createQuery(this._env, this._scope, selector);
    }
    #button(): Query {
      return this.#q(role('button', { name: 'Menu' }));
    }

    async isOpen(): Promise<boolean> {
      return (await this.#button().attribute('aria-expanded')) === 'true';
    }

    async toggle(): Promise<void> {
      await this.#button().click();
    }

    /** The names of the menu items, in order. */
    async items(): Promise<string[]> {
      const items = this.#q(ITEM);
      return (await items.texts()).map((t) => t.replace(/\s+/g, ' ').trim());
    }

    /** The link of each menu item that is a link. */
    async links(): Promise<Record<string, string | null>> {
      const out: Record<string, string | null> = {};
      for (const item of await this.#q(ITEM).all()) {
        const href = await item.attribute('href');
        if (href) out[(await item.text()).trim()] = href;
      }
      return out;
    }

    async choose(name: string | RegExp): Promise<void> {
      for (const item of await this.#q(ITEM).all()) {
        const text = (await item.text()).replace(/\s+/g, ' ').trim();
        if (typeof name === 'string' ? text === name : name.test(text))
          return item.click();
      }
      throw new Error(`The menu has no item ${name}.`);
    }

    async escape(): Promise<void> {
      await this.#button().press('Escape');
    }
  },
);
export type SiteMenuHarness = InstanceType<typeof SiteMenuHarness>;
