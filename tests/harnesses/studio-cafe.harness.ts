import {
  ComponentHarness,
  createQuery,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from './host';

/** The cafe of a post, in the side panel of the post page (studio/cafe-picker.gts). */
export const CafePickerHarness = host(
  testId('cafe-picker'),
  class CafePickerHarness extends ComponentHarness {
    #q(selector: Selector, scope: Selector[] = []): Query {
      return createQuery(this._env, [...this._scope, ...scope], selector);
    }

    /** The name of the cafe of the post, or '' when it has none. */
    async current(): Promise<string> {
      const name = this.#q(testId('cafe-current'));
      return (await name.count()) ? (await name.text()).trim() : '';
    }

    async search(text: string): Promise<void> {
      await this.#q(role('searchbox', { name: 'Find a cafe' })).fill(text);
    }

    /** The cafes that the search found, as "name, city". */
    async results(): Promise<string[]> {
      return (
        await this.#q(role('button'), [testId('cafe-results')]).texts()
      ).map((t) => t.trim());
    }

    async pick(name: string | RegExp): Promise<void> {
      await this.#q(role('button', { name }), [testId('cafe-results')]).click();
    }

    async clickNew(): Promise<void> {
      await this.#q(role('button', { name: /New cafe/ })).click();
    }

    async clickRemove(): Promise<void> {
      await this.#q(role('button', { name: 'Remove the cafe' })).click();
    }
  },
);
export type CafePickerHarness = InstanceType<typeof CafePickerHarness>;

/** The cafe page of the studio: the cafe form and its map pin (studio/cafe-page.gts). */
export const StudioCafeHarness = host(
  testId('studio-cafe'),
  class StudioCafeHarness extends ComponentHarness {
    #q(selector: Selector, scope: Selector[] = []): Query {
      return createQuery(this._env, [...this._scope, ...scope], selector);
    }

    /** The breadcrumb above the page: its links and the page. */
    async crumbs(): Promise<string[]> {
      return (
        await this.#q(role('listitem'), [testId('studio-crumbs')]).texts()
      )
        .map((t) => t.trim())
        .filter(Boolean);
    }

    async heading(): Promise<string> {
      return (await this.#q(role('heading', { level: 1 })).text()).trim();
    }

    async value(label: string): Promise<string> {
      return this.#q(role('textbox', { name: label })).inputValue();
    }

    async fill(label: string, text: string): Promise<void> {
      await this.#q(role('textbox', { name: label })).fill(text);
    }

    /** The pin as "lat, lng", or "No pin". */
    async pin(): Promise<string> {
      return (await this.#q(testId('cafe-pin')).text()).trim();
    }

    async clickRemovePin(): Promise<void> {
      await this.#q(role('button', { name: 'Remove the pin' })).click();
    }

    async clickSave(): Promise<void> {
      await this.#q(role('button', { name: 'Save' })).click();
    }

    async message(): Promise<string> {
      return (await this.#q(role('status')).text()).trim();
    }
  },
);
export type StudioCafeHarness = InstanceType<typeof StudioCafeHarness>;
