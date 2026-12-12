import {
  ComponentHarness,
  createQuery,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from './host';

/** The dictation into the text fields of a form (studio/dictate.gts). */
export const StudioDictateHarness = host(
  testId('dictate'),
  class StudioDictateHarness extends ComponentHarness {
    #q(selector: Selector): Query {
      return createQuery(this._env, this._scope, selector);
    }

    /** The names of the microphone buttons, one for each text field. */
    async buttons(): Promise<string[]> {
      return (
        await Promise.all(
          Array.from(
            { length: await this.#q(testId('dictate-button')).count() },
            (_, i) =>
              this.#q(testId('dictate-button')).nth(i).attribute('aria-label'),
          ),
        )
      ).map((name) => name ?? '');
    }

    /** Taps the microphone of the field with this name: the first tap starts, the next stops. */
    async tap(field: string): Promise<void> {
      await this.#q(
        role('button', {
          name: new RegExp(`(Dictate into|Stop the dictation into) ${field}$`),
        }),
      ).click();
    }

    /** Whether the microphone of this field can be tapped. */
    async enabled(field: string): Promise<boolean> {
      return (
        (await this.#q(
          role('button', { name: `Dictate into ${field}` }),
        ).attribute('disabled')) === null
      );
    }

    /** The line under the field that listens, or that failed. */
    async status(): Promise<string> {
      const line = this.#q(testId('dictate-status'));
      return (await line.count()) ? (await line.text()).trim() : '';
    }

    async value(field: string): Promise<string> {
      return this.#q(role('textbox', { name: field })).inputValue();
    }
  },
);
