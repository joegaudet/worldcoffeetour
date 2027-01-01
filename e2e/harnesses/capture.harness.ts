import {
  ComponentHarness,
  createQuery,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from '../../tests/harnesses/host';

/** The cafe capture of the studio (studio/capture-page.gts). */
export const CaptureHarness = host(
  testId('studio-capture'),
  class CaptureHarness extends ComponentHarness {
    #q(selector: Selector): Query {
      return createQuery(this._env, this._scope, selector);
    }

    /** The step that shows: "Shoot", "Rate and tell" or "Post". */
    async step(): Promise<string> {
      // The mirror of the strip has a copy of the page: the first one is the page.
      return (await this.#q(testId('capture-step')).nth(0).text())
        .replace(/\s+/g, ' ')
        .replace(/^.*· /, '')
        .trim();
    }

    /** What the page says after a tap on a locked step. */
    async lockNote(): Promise<string> {
      return (await this.#q(testId('capture-lock')).nth(0).text()).trim();
    }

    /** Whether the ball of the microphone shows in the page. */
    async ballShows(): Promise<boolean> {
      return this.#q(
        role('button', { name: /^(Start a|Stop the) recording$/ }),
      ).isVisible();
    }

    /** A press on the ball: it starts a take, or stops it. */
    async pressBall(): Promise<void> {
      await this.#q(
        role('button', { name: /^(Start a|Stop the) recording$/ }),
      ).click();
    }

    /** Whether a take records: the page says "Listening". */
    async records(): Promise<boolean> {
      return (await this.#q(testId('capture-talking')).count()) > 0;
    }
  },
);
export type CaptureHarness = InstanceType<typeof CaptureHarness>;
