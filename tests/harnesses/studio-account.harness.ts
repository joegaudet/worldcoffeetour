import {
  ComponentHarness,
  createQuery,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from './host';

/** The account page of the studio (studio/account-page.gts). */
export const StudioAccountHarness = host(
  testId('studio-account'),
  class StudioAccountHarness extends ComponentHarness {
    #q(selector: Selector, scope: Selector[] = []): Query {
      return createQuery(this._env, [...this._scope, ...scope], selector);
    }

    /** Fills the password form and sends it. */
    async changePassword(current: string, password: string): Promise<void> {
      await this.#q(testId('account-current')).fill(current);
      await this.#q(testId('account-new')).fill(password);
      await this.#q(role('button', { name: 'Change the password' })).click();
    }

    async signOutEverywhere(): Promise<void> {
      await this.#q(role('button', { name: 'Sign out everywhere' })).click();
    }

    async status(): Promise<string> {
      return (await this.#q(role('status')).text()).trim();
    }
  },
);
export type StudioAccountHarness = InstanceType<typeof StudioAccountHarness>;
