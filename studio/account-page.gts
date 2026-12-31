import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { on } from '@ember/modifier';
import { Button, Icon, Input, Label, Page } from '@ember-joinery/ember';
import type { AccountResult } from './types';
import { KeyRound, LogOut } from './icons';

/**
 * The credentials of the signed-in user: a new password (with the current one), and sign out
 * everywhere. Both end the other sessions of the user (server/studio-auth.ts).
 */
export default class AccountPage extends Component<{
  Args: {
    onChangePassword: (
      current: string,
      password: string,
    ) => Promise<AccountResult>;
    onSignOutEverywhere: () => Promise<AccountResult>;
  };
}> {
  @tracked message = '';
  @tracked busy = false;

  change = async (event: SubmitEvent) => {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    const value = (key: string) => {
      const v = data.get(key);
      return typeof v === 'string' ? v : '';
    };
    this.busy = true;
    try {
      const answer = await this.args.onChangePassword(
        value('current'),
        value('password'),
      );
      if (answer.ok) form.reset();
      this.message = answer.ok
        ? 'Password changed. Your other devices are signed out.'
        : answer.message;
    } finally {
      this.busy = false;
    }
  };

  signOutEverywhere = async () => {
    const answer = await this.args.onSignOutEverywhere();
    if (!answer.ok) this.message = answer.message;
  };

  <template>
    <Page class="studio-page" data-testid="studio-account" as |page|>
      <page.Header>
        <page.Title>Password</page.Title>
        <page.Description>A new password ends your sessions on the other
          devices.</page.Description>
      </page.Header>
      <page.Body>
        <p role="status" class="studio-message">{{this.message}}</p>
        <form class="studio-user-add" {{on "submit" this.change}}>
          <Label for="account-current">Current password</Label>
          <Input
            id="account-current"
            name="current"
            type="password"
            autocomplete="current-password"
            required
            data-testid="account-current"
          />
          <Label for="account-new">New password (12 characters or more)</Label>
          <Input
            id="account-new"
            name="password"
            type="password"
            autocomplete="new-password"
            minlength="12"
            required
            data-testid="account-new"
          />
          <Button type="submit" disabled={{this.busy}}><Icon
              @icon={{KeyRound}}
            />Change the password</Button>
        </form>
        <Button @variant="outline" {{on "click" this.signOutEverywhere}}><Icon
            @icon={{LogOut}}
          />Sign out everywhere</Button>
      </page.Body>
    </Page>
  </template>
}
