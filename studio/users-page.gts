import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { fn } from '@ember/helper';
import type Owner from '@ember/owner';
import { on } from '@ember/modifier';
import {
  Button,
  Icon,
  Input,
  Item,
  Label,
  NativeSelect,
  Page,
} from '@ember-joinery/ember';
import type { StudioUser } from '../server/users-store';
import { ROLES, type Role } from '../server/studio-policy';
import type { NewStudioUser, UserResult } from './types';
import { Trash2, UserPlus } from './icons';

const ROLE_TEXT: Record<Role, string> = {
  owner: 'Owner: all of the studio',
  editor: 'Editor: posts, cafes, photos, Instagram',
  moderator: 'Moderator: comments only',
};
const roleText = (role: Role) => ROLE_TEXT[role];

interface Signature {
  Args: {
    users: StudioUser[];
    onAdd: (user: NewStudioUser) => Promise<UserResult>;
    onRole: (id: string, role: Role) => Promise<UserResult>;
    onRemove: (id: string) => Promise<UserResult>;
  };
}

/**
 * The users of the studio and their roles (server/studio-policy.ts): the owner adds a user with
 * a first password, changes a role, or removes a user. The server keeps one owner at least.
 */
export default class UsersPage extends Component<Signature> {
  /** The list as this page changed it: it starts as the list of the server. */
  @tracked users: StudioUser[];
  @tracked message = '';
  @tracked busy = false;

  constructor(owner: Owner, args: Signature['Args']) {
    super(owner, args);
    this.users = args.users;
  }

  setRole = async (user: StudioUser, role: string) => {
    const answer = await this.args.onRole(user.id, role as Role);
    if (answer.ok)
      this.users = this.users.map((u) => (u.id === user.id ? answer.user : u));
    else this.users = [...this.users]; // The select shows the old role again.
    this.message = answer.ok
      ? `${user.username} is now ${answer.user.role}.`
      : answer.message;
  };

  /** The first tap on Remove asks; the second removes. */
  @tracked confirming: string | null = null;
  asks = (user: StudioUser) => this.confirming === user.id;
  removeText = (user: StudioUser) =>
    this.asks(user) ? 'Remove for good' : 'Remove';
  removeLook = (user: StudioUser) =>
    this.asks(user) ? 'destructive' : 'outline';

  remove = async (user: StudioUser) => {
    if (this.confirming !== user.id) {
      this.confirming = user.id;
      return;
    }
    this.confirming = null;
    const answer = await this.args.onRemove(user.id);
    if (answer.ok) this.users = this.users.filter((u) => u.id !== user.id);
    this.message = answer.ok ? `Removed ${user.username}.` : answer.message;
  };

  add = async (event: SubmitEvent) => {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    const raw = (key: string) => {
      const value = data.get(key);
      return typeof value === 'string' ? value : '';
    };
    const text = (key: string) => raw(key).trim();
    this.busy = true;
    try {
      const answer = await this.args.onAdd({
        username: text('username'),
        name: text('name') || null,
        role: text('role') as Role,
        password: raw('password'),
      });
      if (answer.ok) {
        this.users = [...this.users, answer.user];
        form.reset();
      }
      this.message = answer.ok
        ? `Added ${answer.user.username}. Send them the password: the studio does not.`
        : answer.message;
    } finally {
      this.busy = false;
    }
  };

  <template>
    <Page class="studio-page" data-testid="studio-users" as |page|>
      <page.Header>
        <page.Title>Users</page.Title>
        <page.Description>Each user signs in with a user name and a password,
          then can add a passkey. The role sets what the user can do.</page.Description>
      </page.Header>
      <page.Body>
        <p role="status" class="studio-message">{{this.message}}</p>
        {{#each this.users key="id" as |u|}}
          <Item @variant="outline" as |i|>
            <i.Content>
              <i.Title data-testid="studio-user-name">{{u.username}}</i.Title>
              {{#if u.name}}
                <i.Description>{{u.name}}</i.Description>
              {{/if}}
            </i.Content>
            <i.Actions>
              <NativeSelect
                @value={{u.role}}
                @onValueChange={{fn this.setRole u}}
                @size="sm"
                aria-label="Role of {{u.username}}"
                as |s|
              >
                {{#each ROLES as |r|}}
                  <s.Option @value={{r}}>{{roleText r}}</s.Option>
                {{/each}}
              </NativeSelect>
              <Button
                @size="sm"
                @variant={{this.removeLook u}}
                aria-label="Remove {{u.username}}{{if
                  (this.asks u)
                  ' for good'
                }}"
                {{on "click" (fn this.remove u)}}
              ><Icon @icon={{Trash2}} />{{this.removeText u}}</Button>
            </i.Actions>
          </Item>
        {{/each}}

        <form
          class="studio-user-add"
          data-testid="studio-user-add"
          {{on "submit" this.add}}
        >
          <h2>Add a user</h2>
          <Label for="new-username">User name</Label>
          <Input
            id="new-username"
            name="username"
            autocomplete="off"
            autocapitalize="none"
            required
          />
          <Label for="new-name">Name</Label>
          <Input id="new-name" name="name" autocomplete="off" />
          <Label for="new-role">Role</Label>
          <NativeSelect id="new-role" name="role" @defaultValue="editor" as |s|>
            {{#each ROLES as |r|}}
              <s.Option @value={{r}}>{{roleText r}}</s.Option>
            {{/each}}
          </NativeSelect>
          <Label for="new-password">First password (12 characters or more)</Label>
          <Input
            id="new-password"
            name="password"
            type="password"
            autocomplete="new-password"
            minlength="12"
            required
            data-testid="studio-user-password"
          />
          <Button type="submit" disabled={{this.busy}}><Icon
              @icon={{UserPlus}}
            />Add the user</Button>
        </form>
      </page.Body>
    </Page>
  </template>
}
