import {
  ComponentHarness,
  createQuery,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { GridHarness } from '@ember-lattice/test-support';
import { host } from './host';

/** The cafes list of the studio (studio/cafes-page.gts). */
export const StudioCafesHarness = host(
  testId('studio-cafes'),
  class StudioCafesHarness extends ComponentHarness {
    #q(selector: Selector, scope: Selector[] = []): Query {
      return createQuery(this._env, [...this._scope, ...scope], selector);
    }

    /** The cafes grid (Lattice). */
    grid(): GridHarness {
      return GridHarness.named(this._env, 'Cafes', this._scope);
    }

    /** The filter choices, as "Label count". */
    async filters(): Promise<string[]> {
      return this.#q(role('radio'), [testId('studio-cafe-filter')]).map(
        async (b) => (await b.text()).replace(/\s+/g, ' ').trim(),
      );
    }

    async pickFilter(name: RegExp): Promise<void> {
      await this.#q(role('radio', { name }), [
        testId('studio-cafe-filter'),
      ]).click();
    }

    async search(words: string): Promise<void> {
      await this.#q(role('searchbox', { name: 'Search cafes' })).fill(words);
    }

    /** Where the link of a cafe goes. */
    async linkOf(name: string): Promise<string | null> {
      return this.#q(role('link', { name })).attribute('href');
    }
  },
);
export type StudioCafesHarness = InstanceType<typeof StudioCafesHarness>;
