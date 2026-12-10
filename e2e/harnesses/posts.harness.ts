import {
  ComponentHarness,
  createQuery,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from '../../tests/harnesses/host';

const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

/** The Posts page of the studio on a phone (studio/posts-page.gts): the cards. */
export const PostsHarness = host(
  testId('studio-posts'),
  class PostsHarness extends ComponentHarness {
    #q(selector: Selector, scope: Selector[] = []): Query {
      return createQuery(this._env, [...this._scope, ...scope], selector);
    }

    /** The heading: "Posts" and the count of all posts. */
    async title(): Promise<string> {
      return clean(await this.#q(role('heading', { level: 1 })).text());
    }

    /** The first cards, each as one line of text. */
    async cards(count: number): Promise<string[]> {
      const all = await this.#q(role('listitem'), [
        testId('studio-post-cards'),
      ]).all();
      return Promise.all(
        all.slice(0, count).map(async (c) => clean(await c.text())),
      );
    }

    /** The status chips, as "Label count". */
    async chips(): Promise<string[]> {
      return (
        await this.#q(role('radio'), [testId('studio-status')]).texts()
      ).map(clean);
    }

    /** Opens a post: a tap on its card. */
    async open(title: string): Promise<void> {
      await this.#q(role('link', { name: new RegExp(`^${title}\\b`) }), [
        testId('studio-post-cards'),
      ]).click();
    }

    /** The text of the card that is marked: the post that shows beside the list. */
    async chosen(): Promise<string | null> {
      const all = await this.#q(role('link'), [
        testId('studio-post-cards'),
      ]).all();
      for (const card of all)
        if ((await card.attribute('aria-current')) === 'true')
          return clean(await card.text());
      return null;
    }

    /** Whether the page shows. */
    async shows(): Promise<boolean> {
      return this.#q(role('heading', { level: 1 })).isVisible();
    }
  },
);
export type PostsHarness = InstanceType<typeof PostsHarness>;
