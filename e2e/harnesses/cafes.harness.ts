import {
  ComponentHarness,
  createQuery,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from '../../tests/harnesses/host';

const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

/** The Cafes page of the studio on a phone (studio/cafes-page.gts): groups by place. */
export const CafesHarness = host(
  testId('studio-cafes'),
  class CafesHarness extends ComponentHarness {
    #q(selector: Selector, scope: Selector[] = []): Query {
      return createQuery(this._env, [...this._scope, ...scope], selector);
    }

    /** The headers of the groups, as "Title count". */
    async heads(): Promise<string[]> {
      return (await this.#q(testId('studio-group-head')).texts()).map(clean);
    }

    /** Opens a cafe: a tap on its row. */
    async open(name: string): Promise<void> {
      await this.#q(role('link', { name: new RegExp(`^${name}$`) })).click();
    }
  },
);
export type CafesHarness = InstanceType<typeof CafesHarness>;
