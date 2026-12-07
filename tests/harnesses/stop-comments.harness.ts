import {
  ComponentHarness,
  createQuery,
  label,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from './host';

/** The comments of a stop (components/stop-comments.gts): the list and the composer. */
export const StopCommentsHarness = host(
  role('region', { name: /^Comments/ }),
  class StopCommentsHarness extends ComponentHarness {
    #q(selector: Selector, scope: Selector[] = []): Query {
      return createQuery(this._env, [...this._scope, ...scope], selector);
    }
    #items(): Query {
      return this.#q(role('listitem'), [role('list', { name: 'Comments' })]);
    }

    #texts(): Query {
      return this.#q(testId('comment-text'), [
        role('list', { name: 'Comments' }),
      ]);
    }

    /** The text of each comment in the list: the approved ones, then mine. */
    async comments(): Promise<string[]> {
      return this.#texts().texts();
    }

    /** The text of each comment that waits for Joe. */
    async waiting(): Promise<string[]> {
      const items = await this.#items().texts();
      const bodies = await this.comments();
      return bodies.filter((_, i) => items[i]?.includes('Waiting for Joe'));
    }

    /** The number in the badge beside the heading. */
    async badge(): Promise<string> {
      return this.#q(testId('comments-count')).text();
    }

    async write(name: string, body: string): Promise<void> {
      await this.#q(label(/^Your name/)).fill(name);
      await this.#q(label(/^Comment(?!s)/)).fill(body);
    }

    async post(): Promise<void> {
      await this.#q(role('button', { name: /Post comment/ })).click();
    }

    /** The error next to each field, or null where it shows none. */
    async errors(): Promise<{ name: string | null; body: string | null }> {
      const read = async (id: string) => {
        const error = this.#q(testId(id));
        return (await error.isVisible()) ? error.text() : null;
      };
      return { name: await read('err-name'), body: await read('err-body') };
    }

    /** The fields marked invalid. */
    async invalidFields(): Promise<string[]> {
      const out: string[] = [];
      if (
        (await this.#q(label(/^Your name/)).attribute('aria-invalid')) ===
        'true'
      )
        out.push('name');
      if (
        (await this.#q(label(/^Comment(?!s)/)).attribute('aria-invalid')) ===
        'true'
      )
        out.push('body');
      return out;
    }

    async draft(): Promise<string> {
      return this.#q(label(/^Comment(?!s)/)).inputValue();
    }

    /** The trap field for bots: its tab index and its autocomplete. */
    async honeypot(): Promise<{
      tabindex: string | null;
      autocomplete: string | null;
    }> {
      const field = this.#q(testId('honeypot'));
      return {
        tabindex: await field.attribute('tabindex'),
        autocomplete: await field.attribute('autocomplete'),
      };
    }
  },
);
export type StopCommentsHarness = InstanceType<typeof StopCommentsHarness>;
