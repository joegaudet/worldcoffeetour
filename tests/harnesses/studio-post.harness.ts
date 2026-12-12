import {
  ComponentHarness,
  createQuery,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from './host';

/** The post page of the studio (studio/post-page.gts). */
export const StudioPostHarness = host(
  testId('studio-post'),
  class StudioPostHarness extends ComponentHarness {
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

    async status(): Promise<string> {
      return (await this.#q(testId('post-status')).text()).trim();
    }

    /** The names of what the post still needs. */
    async needs(): Promise<string[]> {
      return (
        await this.#q(role('listitem'), [testId('post-needs')]).texts()
      ).map((t) => t.trim());
    }

    /** The review of the post on a phone: its place, its needs, its caption and its story. */
    async review(): Promise<string> {
      return (await this.#q(testId('post-review')).text())
        .replace(/\s+/g, ' ')
        .trim();
    }

    /** Whether the form of the post shows. On a phone it is the page after the review. */
    async hasForm(): Promise<boolean> {
      return (await this.#q(role('button', { name: 'Save' })).count()) > 0;
    }

    /** Presses Edit of the review. */
    async edit(): Promise<void> {
      await this.#q(role('button', { name: 'Edit' })).click();
    }

    /** Presses Interview of the review, or the dictation button of the form. */
    async interview(): Promise<void> {
      await this.#q(
        role('button', { name: /Interview|interview you/ }),
      ).click();
    }

    /** Presses Photos of the review. */
    async photos(): Promise<void> {
      await this.#q(role('button', { name: 'Photos' })).click();
    }

    async value(label: string): Promise<string> {
      return this.#q(role('textbox', { name: label })).inputValue();
    }

    async fill(label: string, text: string): Promise<void> {
      await this.#q(role('textbox', { name: label })).fill(text);
    }

    /** Whether the Save button shows the studio's Save icon (studio/form-icons.gts). */
    async saveHasIcon(): Promise<boolean> {
      return (
        (await this.#q(testId('form-icon-submit'), [
          role('button', { name: 'Save' }),
        ]).count()) > 0
      );
    }

    async clickSave(): Promise<void> {
      await this.#q(role('button', { name: 'Save' })).click();
    }

    /** The names of the status buttons (Publish, Unpublish, Archive, Restore as draft). */
    async actions(): Promise<string[]> {
      return (
        await this.#q(role('button'), [testId('post-actions')]).texts()
      ).map((t) => t.trim());
    }

    async isEnabled(action: string): Promise<boolean> {
      const button = this.#q(role('button', { name: action }), [
        testId('post-actions'),
      ]);
      return (await button.attribute('disabled')) === null;
    }

    async act(action: string): Promise<void> {
      await this.#q(role('button', { name: action }), [
        testId('post-actions'),
      ]).click();
    }

    /** The result of the last save or status change. */
    async message(): Promise<string> {
      return (await this.#q(role('status')).text()).trim();
    }

    /** The note of a post that the user can read but not change, or null. */
    async readOnlyNote(): Promise<string | null> {
      const note = this.#q(testId('post-read-only'));
      return (await note.count())
        ? (await note.text()).replace(/\s+/g, ' ').trim()
        : null;
    }

    /** The Save button and the side panels (cafe, photos) show. */
    async canEdit(): Promise<boolean> {
      return (await this.#q(role('button', { name: 'Save' })).count()) > 0;
    }

    async siteLink(): Promise<string | null> {
      return this.#q(role('link', { name: /View on the site/ })).attribute(
        'href',
      );
    }
  },
);
export type StudioPostHarness = InstanceType<typeof StudioPostHarness>;
