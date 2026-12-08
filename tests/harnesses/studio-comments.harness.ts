import {
  ComponentHarness,
  createQuery,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from './host';

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/** The comments page of the studio (studio/comments-page.gts). */
export const StudioCommentsHarness = host(
  testId('studio-comments'),
  class StudioCommentsHarness extends ComponentHarness {
    #q(selector: Selector, scope: Selector[] = []): Query {
      return createQuery(this._env, [...this._scope, ...scope], selector);
    }

    /** The tabs, as "Label count". */
    async tabs(): Promise<string[]> {
      return this.#q(role('tab')).map(async (t) => squash(await t.text()));
    }

    async openTab(name: RegExp): Promise<void> {
      await this.#q(role('tab', { name })).click();
    }

    /** The items of the tab that shows, as their text. */
    async items(): Promise<string[]> {
      return this.#q(testId('studio-comment'), [role('tabpanel')]).map(
        async (i) => squash(await i.text()),
      );
    }

    /** The empty state of the tab that shows, or null. */
    async empty(): Promise<string | null> {
      const e = this.#q(testId('studio-comments-empty'), [role('tabpanel')]);
      return (await e.count()) ? squash(await e.text()) : null;
    }

    /** Approves or removes the comment of this reader. */
    async act(button: 'Approve' | 'Remove', name: string): Promise<void> {
      await this.#q(
        role('button', { name: `${button} the comment of ${name}` }),
      ).click();
    }

    async status(): Promise<string> {
      return squash(await this.#q(role('status')).text());
    }
  },
);
export type StudioCommentsHarness = InstanceType<typeof StudioCommentsHarness>;
