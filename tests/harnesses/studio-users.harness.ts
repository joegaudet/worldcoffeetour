import {
  ComponentHarness,
  createQuery,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from './host';

/** The users page of the studio (studio/users-page.gts). */
export const StudioUsersHarness = host(
  testId('studio-users'),
  class StudioUsersHarness extends ComponentHarness {
    #q(selector: Selector, scope: Selector[] = []): Query {
      return createQuery(this._env, [...this._scope, ...scope], selector);
    }

    /** The users, as "username role". */
    async users(): Promise<string[]> {
      const names = (await this.#q(testId('studio-user-name')).texts()).map(
        (t) => t.trim(),
      );
      return Promise.all(
        names.map(async (n) => `${n} ${await this.roleOf(n)}`),
      );
    }

    async roleOf(username: string): Promise<string> {
      return this.#q(
        role('combobox', { name: `Role of ${username}` }),
      ).inputValue();
    }

    async setRole(username: string, value: string): Promise<void> {
      await this.#q(
        role('combobox', { name: `Role of ${username}` }),
      ).selectOption(value);
    }

    /** Presses Remove, which asks first. */
    async askToRemove(username: string): Promise<void> {
      await this.#q(role('button', { name: `Remove ${username}` })).click();
    }

    async confirmRemove(username: string): Promise<void> {
      await this.#q(
        role('button', { name: `Remove ${username} for good` }),
      ).click();
    }

    /** Fills the form of a new user and sends it. */
    async add(user: {
      username: string;
      name?: string;
      role: string;
      password: string;
    }): Promise<void> {
      const form = [testId('studio-user-add')];
      await this.#q(role('textbox', { name: 'User name' }), form).fill(
        user.username,
      );
      if (user.name)
        await this.#q(role('textbox', { name: /^Name/ }), form).fill(user.name);
      await this.#q(role('combobox', { name: 'Role' }), form).selectOption(
        user.role,
      );
      await this.#q(testId('studio-user-password'), form).fill(user.password);
      await this.#q(role('button', { name: 'Add the user' }), form).click();
    }

    async status(): Promise<string> {
      return (await this.#q(role('status')).text()).trim();
    }
  },
);
export type StudioUsersHarness = InstanceType<typeof StudioUsersHarness>;
