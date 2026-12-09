import {
  ComponentHarness,
  createQuery,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from './host';

/** The calendar of the posts in the studio (studio/calendar-page.gts). */
export const StudioCalendarHarness = host(
  testId('studio-calendar'),
  class StudioCalendarHarness extends ComponentHarness {
    #q(selector: Selector, scope: Selector[] = []): Query {
      return createQuery(this._env, [...this._scope, ...scope], selector);
    }

    /** The month that shows ("December 2026"). */
    async month(): Promise<string> {
      return (await this.#q(testId('calendar-month')).text()).trim();
    }

    /** The days that have posts, as their button names ("3 December, 1 post"). */
    async busyDays(): Promise<string[]> {
      const days = this.#q(testId('calendar-busy-day'));
      const out: string[] = [];
      for (let i = 0; i < (await days.count()); i++)
        out.push((await days.nth(i).attribute('aria-label')) ?? '');
      return out;
    }

    async pickDay(name: string): Promise<void> {
      await this.#q(role('button', { name })).click();
    }

    /** The posts of the day that is open, one line each. */
    async dayPosts(): Promise<string[]> {
      return (
        await this.#q(role('listitem'), [testId('calendar-day-posts')]).texts()
      ).map((t) => t.replace(/\s+/g, ' ').trim());
    }

    async previous(): Promise<void> {
      await this.#q(role('button', { name: 'Previous month' })).click();
    }

    async next(): Promise<void> {
      await this.#q(role('button', { name: 'Next month' })).click();
    }

    async today(): Promise<void> {
      await this.#q(role('button', { name: 'Today' })).click();
    }
  },
);
export type StudioCalendarHarness = InstanceType<typeof StudioCalendarHarness>;
