import {
  ComponentHarness,
  createQuery,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from './host';

/** The passport stamp logo (components/passport-stamp.gts). */
export const PassportStampHarness = host(
  testId('passport-stamp'),
  class PassportStampHarness extends ComponentHarness {
    #q(selector: Selector): Query {
      return createQuery(this._env, this._scope, selector);
    }
    #self(): Query {
      return createQuery(
        this._env,
        this._scope.slice(0, -1),
        testId('passport-stamp'),
      );
    }

    /** The name a screen reader says, or null for the small stamp, which is decoration. */
    async name(): Promise<string | null> {
      const self = this.#self();
      return (await self.attribute('aria-hidden')) === 'true'
        ? null
        : self.attribute('aria-label');
    }

    /** The ring text, or null when the stamp has none (the small stamp). */
    async ringText(): Promise<string | null> {
      const ring = this.#q(testId('stamp-ring'));
      return (await ring.isAbsent())
        ? null
        : (await ring.text()).replace(/\s+/g, ' ').trim();
    }

    async photo(): Promise<string | null> {
      return this.#q(testId('stamp-photo')).attribute('href');
    }
  },
);
export type PassportStampHarness = InstanceType<typeof PassportStampHarness>;

/** Joe's card on the first screen (components/host-card.gts). */
export const HostCardHarness = host(
  role('complementary', { name: 'About Joe' }),
  class HostCardHarness extends ComponentHarness {
    #q(selector: Selector): Query {
      return createQuery(this._env, this._scope, selector);
    }

    async greeting(): Promise<string> {
      return this.#q(role('strong')).text();
    }

    async photo(): Promise<string | null> {
      return this.#q(role('img', { name: 'Joe Gaudet' })).attribute('src');
    }

    async aboutLink(): Promise<string | null> {
      return this.#q(role('link', { name: 'More about me' })).attribute('href');
    }

    async instagramLink(): Promise<{
      href: string | null;
      rel: string | null;
    }> {
      const link = this.#q(role('link', { name: '@joegaudet' }));
      return {
        href: await link.attribute('href'),
        rel: await link.attribute('rel'),
      };
    }
  },
);
export type HostCardHarness = InstanceType<typeof HostCardHarness>;

/** One tool card in the Workbench credits: a Joinery card. */
export const ToolCardHarness = host(
  role('article'),
  class ToolCardHarness extends ComponentHarness {
    #q(selector: Selector): Query {
      return createQuery(this._env, this._scope, selector);
    }

    async name(): Promise<string> {
      return this.#q(role('link')).text();
    }

    async href(): Promise<string | null> {
      return this.#q(role('link')).attribute('href');
    }

    /** The badge: what the tool does for the site. */
    async role(): Promise<string> {
      return this.#q(testId('tool-role')).text();
    }

    /** True when Joinery renders the card and the badge. */
    async isJoinery(): Promise<boolean> {
      const card = createQuery(
        this._env,
        this._scope.slice(0, -1),
        role('article'),
      );
      return (
        (await card.first().attribute('data-slot')) === 'card' &&
        (await this.#q(testId('tool-role')).attribute('data-slot')) === 'badge'
      );
    }
  },
);
export type ToolCardHarness = InstanceType<typeof ToolCardHarness>;

/** "Built with the Ember Workbench" on About (components/workbench-credits.gts). */
export const WorkbenchCreditsHarness = host(
  role('region', { name: /Built with/ }),
  class WorkbenchCreditsHarness extends ComponentHarness {
    async workbenchLink(): Promise<string | null> {
      return createQuery(
        this._env,
        this._scope,
        role('link', { name: 'the Ember Workbench' }),
      ).attribute('href');
    }

    async tools(): Promise<ToolCardHarness[]> {
      return new ToolCardHarness(this._env, this._scope).all();
    }

    /** Each tool card as [name, link, badge], and true when Joinery renders all of them. */
    async toolCards(): Promise<{
      cards: [string, string | null, string][];
      joinery: boolean;
    }> {
      const cards: [string, string | null, string][] = [];
      let joinery = true;
      for (const tool of await this.tools()) {
        cards.push([await tool.name(), await tool.href(), await tool.role()]);
        joinery &&= await tool.isJoinery();
      }
      return { cards, joinery };
    }
  },
);
export type WorkbenchCreditsHarness = InstanceType<
  typeof WorkbenchCreditsHarness
>;

/** The About page card (templates/about.gts). */
export const AboutPageHarness = host(
  testId('about-page'),
  class AboutPageHarness extends ComponentHarness {
    /** Where the close link goes, or null when the card has none. */
    async backLink(): Promise<string | null> {
      const link = createQuery(
        this._env,
        this._scope,
        role('link', { name: /Back to the globe/ }),
      );
      return (await link.isAbsent()) ? null : link.attribute('href');
    }
  },
);
export type AboutPageHarness = InstanceType<typeof AboutPageHarness>;
