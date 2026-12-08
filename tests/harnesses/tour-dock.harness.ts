import {
  ComponentHarness,
  createQuery,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from './host';

type Mode = 'Regions' | 'Timeline';
const STRIP: Record<Mode, string> = {
  Regions: 'dock-regions',
  Timeline: 'dock-timeline',
};
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/** The bottom bar (components/tour-dock.gts): the mode switch, the place chips and the timeline. */
export const TourDockHarness = host(
  role('navigation', { name: 'Browse the tour' }),
  class TourDockHarness extends ComponentHarness {
    #in(scope: Selector[], selector: Selector): Query {
      return createQuery(this._env, [...this._scope, ...scope], selector);
    }
    // A faded-out strip is hidden from the accessibility tree, so the strips go by test id.
    #strip(mode: Mode): Query {
      return this.#in([], testId(STRIP[mode]));
    }
    #chips(): Query {
      return this.#in([testId(STRIP.Regions)], role('link'));
    }
    #ticks(): Query {
      return this.#in([testId(STRIP.Timeline)], role('button'));
    }

    /** The pressed mode. */
    async mode(): Promise<Mode> {
      const timeline = this.#in([], role('button', { name: 'Timeline' }));
      return (await timeline.attribute('aria-pressed')) === 'true'
        ? 'Timeline'
        : 'Regions';
    }

    async switchTo(mode: Mode): Promise<void> {
      await this.#in([], role('button', { name: mode })).click();
    }

    /** The strip out of view: still in the page, but inert. */
    async hiddenStrip(): Promise<Mode | null> {
      for (const mode of ['Regions', 'Timeline'] as const)
        if ((await this.#strip(mode).attribute('inert')) !== null) return mode;
      return null;
    }

    /** The place chips, as "Name count". */
    async chips(): Promise<string[]> {
      return (await this.#chips().texts()).map(squash);
    }

    async chipHrefs(): Promise<(string | null)[]> {
      return this.#chips().map((chip) => chip.attribute('href'));
    }

    /** The chip of the place in view. */
    async currentChip(): Promise<string | null> {
      for (const chip of await this.#chips().all())
        if ((await chip.attribute('aria-current')) === 'true')
          return squash(await chip.text());
      return null;
    }

    /** The slug of each timeline mark, oldest first. */
    async tickSlugs(): Promise<string[]> {
      return this.#ticks().map(
        async (tick) => (await tick.attribute('data-slug')) ?? '',
      );
    }

    /** The slug of the mark of the stop in view. */
    async currentTick(): Promise<string | null> {
      for (const tick of await this.#ticks().all())
        if ((await tick.attribute('aria-current')) === 'true')
          return tick.attribute('data-slug');
      return null;
    }

    /** The "+N" chip when the strip has no room for every place, else null. */
    async moreChip(): Promise<string | null> {
      const more = this.#in([], role('button', { name: /more places/ }));
      return (await more.isAbsent()) ? null : squash(await more.text());
    }

    async openMore(): Promise<void> {
      await this.#in([], role('button', { name: /more places/ })).click();
    }

    /** The places in the sheet of the "+N" chip, as "Name count". */
    async sheetPlaces(): Promise<string[]> {
      const sheet = createQuery(
        this._env,
        [],
        role('dialog', { name: /places/i }),
      );
      if (await sheet.isAbsent()) return [];
      return (
        await createQuery(
          this._env,
          [role('dialog', { name: /places/i })],
          role('link'),
        ).texts()
      ).map(squash);
    }

    /** The most that a year or a mark is off the strip's center line, in whole CSS pixels. */
    async centerDrift(): Promise<number> {
      const strip = await this.#strip('Timeline').boundingBox();
      const line = strip.y + strip.height / 2;
      const items = [
        ...(await this.#ticks().all()),
        ...(await this.#in(
          [testId(STRIP.Timeline)],
          testId('dock-year'),
        ).all()),
      ];
      let drift = 0;
      for (const item of items) {
        const box = await item.boundingBox();
        drift = Math.max(drift, Math.abs(box.y + box.height / 2 - line));
      }
      return Math.round(drift);
    }

    async years(): Promise<number> {
      return this.#in([testId(STRIP.Timeline)], testId('dock-year')).count();
    }
  },
);
export type TourDockHarness = InstanceType<typeof TourDockHarness>;
