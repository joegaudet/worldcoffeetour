import {
  ComponentHarness,
  createQuery,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from './host';

/** The parts of the WCT Marquetry catalog that a harness reads (studio/ask/registry.gts). */
abstract class AskPartHarness extends ComponentHarness {
  protected q(selector: Selector): Query {
    return createQuery(this._env, this._scope, selector);
  }

  /** The labels of the chips, in order. */
  async chips(): Promise<string[]> {
    return (await this.q(role('button')).texts()).map((t) => t.trim());
  }

  /** The labels of the pressed chips. */
  async pressed(): Promise<string[]> {
    const pressed = await this.q(role('button')).filter(
      async (b) => (await b.attribute('aria-pressed')) === 'true',
    );
    return Promise.all(pressed.map(async (b) => (await b.text()).trim()));
  }

  async tap(label: string): Promise<void> {
    await this.q(role('button', { name: label })).click();
  }

  /** The class of the chip with this label. */
  async chipClass(label: string): Promise<string> {
    return (
      (await this.q(role('button', { name: label })).attribute('class')) ?? ''
    );
  }
}

/** One question of the Interviewer about one photo (`PhotoQuestion`). */
export const AskQuestionHarness = host(
  testId('ask-question'),
  class AskQuestionHarness extends AskPartHarness {
    async question(): Promise<string> {
      return (await this.q(role('heading')).text()).trim();
    }

    /** The class of the heading. */
    async questionClass(): Promise<string> {
      return (await this.q(role('heading')).attribute('class')) ?? '';
    }

    /** The class of the card of the photo and the reason. */
    async cardClass(): Promise<string> {
      return (await this.q(testId('ask-photo')).attribute('class')) ?? '';
    }

    async why(): Promise<string> {
      return (await this.q(testId('ask-photo')).text()).trim();
    }

    /** The photo: its source and its name. */
    async photo(): Promise<{ src: string; name: string }> {
      const img = this.q(role('img'));
      return {
        src: (await img.attribute('src')) ?? '',
        name: (await img.attribute('alt')) ?? '',
      };
    }
  },
);

/** The chips of a question with no photo (`LikeChips`). */
export const AskChipsHarness = host(
  testId('ask-chips'),
  class AskChipsHarness extends AskPartHarness {},
);

/** The caption and the story with their marks (`CopyDraft`). */
export const AskDraftHarness = host(
  testId('ask-draft'),
  class AskDraftHarness extends AskPartHarness {
    async text(): Promise<string> {
      return (await this.q(role('list')).text()).replace(/\s+/g, ' ').trim();
    }

    async drop(line: string): Promise<void> {
      await this.q(role('button', { name: `Drop ${line}` })).click();
    }
  },
);
