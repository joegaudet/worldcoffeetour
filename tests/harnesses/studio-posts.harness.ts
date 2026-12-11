import {
  ComponentHarness,
  createQuery,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { GridHarness } from '@ember-lattice/test-support';
import { host } from './host';

/** The posts page of the studio (studio/posts-page.gts). */
export const StudioPostsHarness = host(
  testId('studio-posts'),
  class StudioPostsHarness extends ComponentHarness {
    #q(selector: Selector, scope: Selector[] = []): Query {
      return createQuery(this._env, [...this._scope, ...scope], selector);
    }

    /** The heading of the page. On a phone it has the count of all posts. */
    async title(): Promise<string> {
      return (await this.#q(role('heading', { level: 1 })).text())
        .replace(/\s+/g, ' ')
        .trim();
    }

    /** The posts grid (Lattice). */
    grid(): GridHarness {
      return GridHarness.named(this._env, 'Posts', this._scope);
    }

    /** The posts as cards (the phone layout), one line each: the text of the card. */
    async cards(): Promise<string[]> {
      return (
        await this.#q(role('listitem'), [testId('studio-post-cards')]).texts()
      ).map((t) => t.replace(/\s+/g, ' ').trim());
    }

    /** The links of the cards, by their names. */
    async cardLinks(): Promise<string[]> {
      const links = this.#q(role('link'), [testId('studio-post-cards')]);
      const out: string[] = [];
      for (let i = 0; i < (await links.count()); i++)
        out.push((await links.nth(i).attribute('href')) ?? '');
      return out;
    }

    /** The status choices (radios of a Joinery toggle group), as "Label count", and which is on. */
    async statuses(): Promise<{ label: string; on: boolean }[]> {
      const out = [];
      for (const b of await this.#q(role('radio'), [
        testId('studio-status'),
      ]).all())
        out.push({
          label: (await b.text()).replace(/\s+/g, ' ').trim(),
          on: (await b.attribute('aria-checked')) === 'true',
        });
      return out;
    }

    async pickStatus(name: RegExp): Promise<void> {
      await this.#q(role('radio', { name }), [testId('studio-status')]).click();
    }

    /** The buttons of the page header. */
    async actions(): Promise<string[]> {
      return (
        await this.#q(role('button'), [testId('studio-posts-actions')]).texts()
      ).map((t) => t.replace(/\s+/g, ' ').trim());
    }

    /** The buttons of the page header that show: studio.css hides some of them by device. */
    async shownActions(): Promise<string[]> {
      const shown = await this.#q(role('button'), [
        testId('studio-posts-actions'),
      ]).filter((button) => button.isVisible());
      return Promise.all(
        shown.map(async (b) => (await b.text()).replace(/\s+/g, ' ').trim()),
      );
    }

    async newCapture(): Promise<void> {
      await this.#q(role('button', { name: 'New at a cafe' })).click();
    }

    async newPost(): Promise<void> {
      await this.#q(role('button', { name: 'New post' })).click();
    }

    /** The icon buttons and links of the rows, by their names ("Edit WIP Coffee"). */
    async rowActions(): Promise<string[]> {
      const names: string[] = [];
      for (const b of await this.#q(testId('studio-row-action')).all())
        names.push(
          ((await b.attribute('aria-label')) ?? '').replace(/\s+/g, ' '),
        );
      return names;
    }

    /** Taps Archive on a post. */
    async archive(title: string): Promise<void> {
      await this.#q(
        role('button', { name: `Archive ${title.replace(/\s+/g, ' ')}` }),
      ).click();
    }

    /** The posts that have a Delete button, by the button's name ("Delete WIP Coffee"). */
    async deletable(): Promise<string[]> {
      const names: string[] = [];
      for (const b of await this.#q(testId('studio-row-action')).all()) {
        const name = (await b.attribute('aria-label')) ?? '';
        if (name.startsWith('Delete ')) names.push(name);
      }
      return names;
    }

    /** Taps Delete on a post, then "Delete for good". */
    async deletePost(title: string): Promise<void> {
      // An accessible name folds runs of spaces to one.
      title = title.replace(/\s+/g, ' ');
      await this.#q(role('button', { name: `Delete ${title}` })).click();
      await this.#q(
        role('button', { name: `Delete ${title} for good` }),
      ).click();
    }

    /** The error of the last delete. */
    async alert(): Promise<string> {
      return (await this.#q(role('alert')).text()).trim();
    }

    async search(words: string): Promise<void> {
      await this.#q(role('searchbox', { name: 'Search posts' })).fill(words);
    }
  },
);
export type StudioPostsHarness = InstanceType<typeof StudioPostsHarness>;
