import Component from '@glimmer/component';
import { fn } from '@ember/helper';
import { LinkTo } from '@ember/routing';
import { modifier } from 'ember-modifier';
import { service } from '@ember/service';
import type RouterService from '@ember/routing/router-service';
import {
  AppShell,
  Avatar,
  DropdownMenu,
  Icon,
  SidebarProvider,
} from '@ember-joinery/ember';
import {
  ChevronsUpDown,
  CalendarDays,
  FileText,
  Globe,
  KeyRound,
  Menu,
  LogOut,
  MessageSquare,
  Store,
  Users,
} from './icons';
import { can } from './authz';
import PassportStamp from '../app/components/passport-stamp';
import type StudioCrumbsService from '../app/services/studio-crumbs';
import type StudioRailService from '../app/services/studio-rail';
import type { StudioUser } from '../server/users-store';

/** The pages of each group, and the kind that the user must read to see a page. */
const CONTENT = [
  { route: 'studio.index', label: 'Posts', icon: FileText, kind: 'post' },
  {
    route: 'studio.calendar',
    label: 'Calendar',
    icon: CalendarDays,
    kind: 'post',
  },
  { route: 'studio.cafes', label: 'Cafes', icon: Store, kind: 'cafe' },
  {
    route: 'studio.comments',
    label: 'Comments',
    icon: MessageSquare,
    kind: 'comment',
  },
] as const;
const TEAM = [
  { route: 'studio.users', label: 'Users', icon: Users, kind: 'user' },
] as const;
const ROLE_LABEL: Record<string, string> = {
  owner: 'Owner',
  editor: 'Editor',
  moderator: 'Moderator',
};

interface Signature {
  Args: {
    /** The comments that wait for review: the badge of Comments. */
    pending: number;
    /** The signed-in user. Null for the bearer token. */
    user: Pick<StudioUser, 'username' | 'role'> | null;
  };
  Blocks: { default: [] };
}

/**
 * The frame of each studio page: a Joinery sidebar (the navigation that the role of the user
 * allows, and the user menu with sign out in its footer) beside the page. The sidebar collapses
 * to its icons (⌘B), and on a phone it opens as a sheet.
 */
export default class StudioShell extends Component<Signature> {
  @service declare router: RouterService;
  @service('studio-crumbs') declare crumbs: StudioCrumbsService;
  @service('studio-rail') declare rail: StudioRailService;

  /** The rail's slot for the actions of the page (studio-rail-actions.gts). */
  railSlot = modifier((element: HTMLElement) => {
    void Promise.resolve().then(() => {
      if (element.isConnected) this.rail.slot = element;
    });
    return () => {
      if (this.rail.slot === element) this.rail.slot = null;
    };
  });

  /** The crumb row: a page puts its breadcrumbs here (studio-crumbs.gts). */
  crumbSlot = modifier((element: HTMLElement) => {
    // After the render: the page read the slot in this render, so it changes in the next one.
    void Promise.resolve().then(() => {
      if (element.isConnected) this.crumbs.slot = element;
    });
    return () => {
      if (this.crumbs.slot === element) this.crumbs.slot = null;
    };
  });

  isActive = (route: string) =>
    route === 'studio.index'
      ? this.router.isActive('studio.index') ||
        this.router.isActive('studio.post')
      : route === 'studio.cafes'
        ? this.router.isActive('studio.cafes') ||
          this.router.isActive('studio.cafe')
        : this.router.isActive(route);

  current = (route: string) => (this.isActive(route) ? 'page' : undefined);

  // The decisions come with the page, so the lists do not change while it shows.
  content = CONTENT.filter((item) => can('read', item.kind));
  team = TEAM.filter((item) => can('read', item.kind));

  roleLabel = (role: string | undefined) =>
    (role && ROLE_LABEL[role]) ?? 'Studio';

  badge = (route: string) =>
    route === 'studio.comments' && this.args.pending > 0
      ? this.args.pending
      : null;

  signOut = () =>
    document
      .querySelector<HTMLFormElement>('[data-studio-signout]')
      ?.requestSubmit();

  go = (url: string) => location.assign(url);

  toAccount = () => void this.router.transitionTo('studio.account');

  isJoe = (user: Signature['Args']['user']) => user?.username === 'joe';
  initial = (user: Signature['Args']['user']) =>
    (user?.username[0] ?? 'S').toUpperCase();

  <template>
    <SidebarProvider @cookieName="studio_sidebar" as |s|>
      <AppShell
        @name="Studio"
        class="studio {{if this.rail.on 'has-rail'}}"
        data-testid="studio-shell"
        as |shell|
      >
        <shell.Sidebar>
          <s.Sidebar @collapsible="icon">
            <s.Header>
              <s.Menu>
                <s.MenuItem>
                  <s.MenuButton @size="lg" @as="a" href="/studio">
                    <img class="studio-logo" src="/joe.jpg" alt="" />
                    <span class="studio-brand">
                      <strong>World Coffee Tour</strong>
                      <span class="muted">Studio</span>
                    </span>
                  </s.MenuButton>
                </s.MenuItem>
              </s.Menu>
            </s.Header>
            <s.Content data-testid="studio-nav">
              <s.Group>
                <s.GroupLabel
                  data-testid="studio-nav-group"
                >Content</s.GroupLabel>
                <s.GroupContent>
                  <s.Menu>
                    {{#each this.content as |item|}}
                      <s.MenuItem>
                        <LinkTo
                          @route={{item.route}}
                          aria-current={{this.current item.route}}
                          {{s.menuButton isActive=(this.isActive item.route)}}
                        >
                          <Icon @icon={{item.icon}} />
                          <span>{{item.label}}</span>
                          {{#let (this.badge item.route) as |count|}}
                            {{#if count}}
                              <span
                                class="studio-nav-count"
                                aria-label="{{count}} wait for review"
                              >{{count}}</span>
                            {{/if}}
                          {{/let}}
                        </LinkTo>
                      </s.MenuItem>
                    {{/each}}
                  </s.Menu>
                </s.GroupContent>
              </s.Group>
              {{#if this.team.length}}
                <s.Group>
                  <s.GroupLabel
                    data-testid="studio-nav-group"
                  >Team</s.GroupLabel>
                  <s.GroupContent>
                    <s.Menu>
                      {{#each this.team as |item|}}
                        <s.MenuItem>
                          <LinkTo
                            @route={{item.route}}
                            aria-current={{this.current item.route}}
                            {{s.menuButton isActive=(this.isActive item.route)}}
                          >
                            <Icon @icon={{item.icon}} />
                            <span>{{item.label}}</span>
                          </LinkTo>
                        </s.MenuItem>
                      {{/each}}
                    </s.Menu>
                  </s.GroupContent>
                </s.Group>
              {{/if}}
              <s.Group>
                <s.GroupLabel data-testid="studio-nav-group">Site</s.GroupLabel>
                <s.GroupContent>
                  <s.Menu>
                    <s.MenuItem>
                      <s.MenuButton
                        @as="a"
                        href="/"
                        target="_blank"
                        rel="noopener noreferrer"
                        @tooltip="The tour"
                      >
                        <Icon @icon={{Globe}} />
                        <span>The tour</span>
                      </s.MenuButton>
                    </s.MenuItem>
                  </s.Menu>
                </s.GroupContent>
              </s.Group>
            </s.Content>
            <s.Footer>
              <s.Menu>
                <s.MenuItem>
                  <DropdownMenu as |m|>
                    <s.MenuButton
                      @size="lg"
                      data-testid="studio-user"
                      {{m.trigger}}
                    >
                      <Avatar class="studio-avatar" as |a|>
                        {{#if (this.isJoe @user)}}
                          <a.Image src="/joe.jpg" alt="" />
                        {{/if}}
                        <a.Fallback>{{this.initial @user}}</a.Fallback>
                      </Avatar>
                      <span class="studio-brand" data-testid="studio-user-name">
                        <strong>{{if @user @user.username "studio"}}</strong>
                        <span class="muted">{{this.roleLabel @user.role}}</span>
                      </span>
                      <Icon @icon={{ChevronsUpDown}} class="studio-chevrons" />
                    </s.MenuButton>
                    <m.Content @side="top" @align="start" @sideOffset={{4}}>
                      {{#if @user}}
                        <m.Item @onSelect={{this.toAccount}}>
                          <Icon @icon={{KeyRound}} />Password
                        </m.Item>
                      {{/if}}
                      <m.Item @onSelect={{fn this.go "/studio/passkeys"}}>
                        <Icon @icon={{KeyRound}} />Passkeys
                      </m.Item>
                      <m.Item @onSelect={{fn this.go "/"}}>
                        <Icon @icon={{Globe}} />The tour
                      </m.Item>
                      <m.Item @onSelect={{fn this.go "/studio?rail=debug"}}>
                        <Icon @icon={{Menu}} />Screen numbers
                      </m.Item>
                      <m.Item @onSelect={{fn this.go "/studio?rail=probe"}}>
                        <Icon @icon={{Menu}} />Strip test
                      </m.Item>
                      <m.Separator />
                      <m.Item @onSelect={{this.signOut}}>
                        <Icon @icon={{LogOut}} />Sign out
                      </m.Item>
                    </m.Content>
                  </DropdownMenu>
                </s.MenuItem>
              </s.Menu>
              <form
                method="post"
                action="/studio/logout"
                hidden
                data-studio-signout
                data-testid="studio-signout"
              ></form>
            </s.Footer>
            <s.Rail />
          </s.Sidebar>
        </shell.Sidebar>
        <shell.Main>
          <header class="studio-topbar" data-testid="studio-topbar">
            <div class="studio-topbar-row">
              {{! The top bar keeps its menu while the Duo rail is not yet proven on the device. }}
              <s.Trigger />
              <a
                class="studio-wordmark"
                href="/studio"
                data-testid="studio-brand"
              >
                <PassportStamp class="studio-wordmark-stamp" />
                <span class="studio-wordmark-name">World Coffee Tour</span>
                <span class="studio-wordmark-tag">Studio</span>
              </a>
            </div>
            <div class="studio-topbar-crumbs" {{this.crumbSlot}}></div>
          </header>
          {{#if this.rail.probe}}
            {{! Tile 1, in the page flow: it runs past the page edge into the strip. }}
            <div class="duo-probe" data-testid="duo-probe">
              <div class="duo-probe-tile duo-probe-flow">1</div>
            </div>
          {{/if}}
          <div data-testid="studio-page">{{yield}}</div>
          {{#if this.rail.debug}}
            <dl class="studio-rail-debug" data-testid="studio-rail-debug">
              {{#each-in this.rail.numbers as |name value|}}
                <dt>{{name}}</dt>
                <dd>{{value}}</dd>
              {{/each-in}}
            </dl>
          {{/if}}
        </shell.Main>
        {{#if this.rail.probe}}
          <div class="duo-probe-tile duo-probe-absolute">2</div>
          <div class="duo-probe-sticky-column">
            <div class="duo-probe-tile duo-probe-sticky">3</div>
          </div>
          <div class="duo-probe-tile duo-probe-fixed">4</div>
          <div class="duo-probe-tile duo-probe-shifted">5</div>
        {{/if}}
        {{#if this.rail.on}}
          {{! Past the right edge of the page, in the strip of the Duo's system rail. }}
          <aside
            class="studio-rail"
            aria-label="Menu and actions"
            data-testid="studio-rail"
          >
            <div class="studio-rail-inner">
              <s.Trigger
                @icon={{Menu}}
                @label="Menu"
                class="studio-rail-menu"
              />
              <div class="studio-rail-actions" {{this.railSlot}}></div>
            </div>
          </aside>
        {{/if}}
      </AppShell>
    </SidebarProvider>
  </template>
}
