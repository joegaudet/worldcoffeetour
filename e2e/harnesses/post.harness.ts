import {
  ComponentHarness,
  createQuery,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from '../../tests/harnesses/host';

const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

/** One post of the studio (studio/post-page.gts): its review on a phone, then its form. */
export const PostHarness = host(
  testId('studio-post'),
  class PostHarness extends ComponentHarness {
    #q(selector: Selector, scope: Selector[] = []): Query {
      return createQuery(this._env, [...this._scope, ...scope], selector);
    }

    async heading(): Promise<string> {
      return clean(await this.#q(role('heading', { level: 1 })).text());
    }

    /** The review: the place, the needs, the caption and the story. */
    async review(): Promise<string> {
      return clean(await this.#q(testId('post-review')).text());
    }

    /** Whether the review shows (not the form). */
    async isReview(): Promise<boolean> {
      return (await this.#q(testId('post-review')).count()) > 0;
    }

    /** Whether the form shows. */
    async isForm(): Promise<boolean> {
      return (await this.#q(role('button', { name: 'Save' })).count()) > 0;
    }

    /** Presses Review of the form beside the list (the open iPhone Duo). */
    async toReview(): Promise<void> {
      await this.#q(role('button', { name: 'Review' })).click();
    }

    /** Presses Edit of the review. */
    async edit(): Promise<void> {
      await this.#q(role('button', { name: 'Edit' })).click();
    }
  },
);
export type PostHarness = InstanceType<typeof PostHarness>;
