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
    /** The month marks: one button for each month with stops. */
    #marks(): Query {
      return this.#in([testId(STRIP.Timeline)], role('button'));
    }
    #timeline(id: string): Query {
      return this.#in([testId(STRIP.Timeline)], testId(id));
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

    /** The month of each timeline mark (YYYY-MM), oldest first. */
    async months(): Promise<string[]> {
      return this.#marks().map(
        async (mark) => (await mark.attribute('data-month')) ?? '',
      );
    }

    /** The month of the stop in view. */
    async currentMonth(): Promise<string | null> {
      for (const mark of await this.#marks().all())
        if ((await mark.attribute('aria-current')) === 'true')
          return mark.attribute('data-month');
      return null;
    }

    /** The height of each mark, in whole CSS pixels, oldest first. */
    async markHeights(): Promise<number[]> {
      return this.#marks().map(async (mark) =>
        Math.round((await mark.boundingBox()).height),
      );
    }

    /** The count of dots: the months with no stop. */
    async dots(): Promise<number> {
      return this.#timeline('dock-dot').count();
    }

    /** The marks of the gaps of whole years with no stop, for example "8 yrs". */
    async gaps(): Promise<string[]> {
      return (await this.#timeline('dock-gap').texts()).map(squash);
    }

    /** Clicks the mark of a month, by its name ("January 2024"). */
    async pickMonth(name: string): Promise<void> {
      await this.#month(name).click();
    }

    /** Puts the pointer on the mark of a month, by its name. */
    async hoverMonth(name: string): Promise<void> {
      await this.#month(name).hover();
    }

    #month(name: string): Query {
      return this.#in(
        [testId(STRIP.Timeline)],
        role('button', { name: new RegExp(`^${name}`) }),
      );
    }

    /** The label above the dock that names the month under the pointer; null when none shows. */
    async readout(): Promise<string | null> {
      const label = this.#in([], testId('dock-readout'));
      return (await label.isAbsent()) ? null : squash(await label.text());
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

    /** The most that a year, a mark or a dot is off the strip's center line, in whole CSS pixels. */
    async centerDrift(): Promise<number> {
      const strip = await this.#strip('Timeline').boundingBox();
      const line = strip.y + strip.height / 2;
      const items = [
        ...(await this.#marks().all()),
        ...(await this.#timeline('dock-year').all()),
        ...(await this.#timeline('dock-dot').all()),
      ];
      let drift = 0;
      for (const item of items) {
        const box = await item.boundingBox();
        drift = Math.max(drift, Math.abs(box.y + box.height / 2 - line));
      }
      return Math.round(drift);
    }

    async years(): Promise<number> {
      return this.#timeline('dock-year').count();
    }
  },
);
export type TourDockHarness = InstanceType<typeof TourDockHarness>;
