import {
  ComponentHarness,
  createQuery,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from './host';

/** The cafe capture page of the studio (studio/capture-page.gts). */
export const StudioCaptureHarness = host(
  testId('studio-capture'),
  class StudioCaptureHarness extends ComponentHarness {
    #q(selector: Selector, scope: Selector[] = []): Query {
      return createQuery(this._env, [...this._scope, ...scope], selector);
    }

    /** The names of the items of the strip, in order ("Photo 1", "Clip 2, site only"). */
    async items(): Promise<string[]> {
      const items = this.#q(role('listitem'), [testId('capture-strip')]);
      const names: string[] = [];
      for (let i = 0; i < (await items.count()); i++)
        names.push((await items.nth(i).attribute('aria-label')) ?? '');
      return names;
    }

    /** The voice takes, as their text. */
    async takes(): Promise<string[]> {
      return (
        await this.#q(role('listitem'), [testId('capture-takes')]).texts()
      ).map((t) => t.replace(/\s+/g, ' ').trim());
    }

    /** Goes to a step: "Shoot", "Rate and tell" or "Post". */
    async step(name: string): Promise<void> {
      await this.#q(role('button', { name }), [
        testId('capture-steps'),
      ]).click();
    }

    /** The name of the step that shows now, without its number. */
    async currentStep(): Promise<string> {
      return (
        await this.#q(testId('capture-current-step'), [
          testId('capture-steps'),
        ]).text()
      )
        .replace(/^\s*\d+\s*/, '')
        .trim();
    }

    async next(): Promise<void> {
      await this.#q(role('button', { name: 'Next' })).click();
    }

    /** Starts a voice take ("Talk"), or stops it ("Stop"). */
    async talk(): Promise<void> {
      await this.#q(role('button', { name: 'Talk' })).click();
    }

    async stopTalking(): Promise<void> {
      await this.#q(role('button', { name: 'Stop' })).click();
    }

    /** Stops the countdown before the post. */
    async wait(): Promise<void> {
      await this.#q(role('button', { name: 'Wait, let me edit' })).click();
    }

    async transcribe(n: number): Promise<void> {
      await this.#q(role('button', { name: `Transcribe take ${n}` })).click();
    }

    async polish(): Promise<void> {
      await this.#q(role('button', { name: 'Polish my narration' })).click();
    }

    /** The edits, one line each: "before → after". */
    async edits(): Promise<string[]> {
      return (
        await this.#q(role('listitem'), [testId('capture-edits')]).texts()
      ).map((t) => t.replace(/\s+/g, ' ').trim());
    }

    async reject(n: number): Promise<void> {
      await this.#q(role('button', { name: `Reject edit ${n}` })).click();
    }

    /** The failed checks and the tone notes. */
    async notes(): Promise<string[]> {
      return (
        await this.#q(role('listitem'), [testId('capture-notes')]).texts()
      ).map((t) => t.replace(/\s+/g, ' ').trim());
    }

    async value(label: string): Promise<string> {
      return this.#q(role('textbox', { name: label })).inputValue();
    }

    /** Taps a rating in the cups: "4 cups", "5+ cups". */
    async rate(rating: string): Promise<void> {
      await this.#q(role('radio', { name: rating }), [
        testId('capture-rating'),
      ]).click();
    }

    async typeCaption(text: string): Promise<void> {
      await this.#q(role('textbox', { name: 'Caption' })).fill(text);
    }

    async saveText(): Promise<void> {
      await this.#q(role('button', { name: 'Save the text' })).click();
    }

    async canPublish(): Promise<boolean> {
      return this.#q(role('button', { name: 'Publish to both' })).isEnabled();
    }

    async publish(): Promise<void> {
      await this.#q(role('button', { name: 'Publish to both' })).click();
    }

    async status(): Promise<string> {
      return (await this.#q(testId('capture-status')).text())
        .replace(/\s+/g, ' ')
        .trim();
    }

    async permalink(): Promise<string | null> {
      return this.#q(role('link', { name: 'See it on Instagram' })).attribute(
        'href',
      );
    }
  },
);
