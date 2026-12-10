import Component from '@glimmer/component';
import { fn } from '@ember/helper';
import { on } from '@ember/modifier';
import { LinkTo } from '@ember/routing';
import { modifier } from 'ember-modifier';
import { service } from '@ember/service';
import type RouterService from '@ember/routing/router-service';
import {
  AppShell,
  Avatar,
  DropdownMenu,
  Icon,
  RailAction,
  RailTabs,
  ShellMenuItems,
  ShellToolbarItems,
  SidebarProvider,
} from '@ember-joinery/ember';
import {
  Camera,
  ChevronsUpDown,
  CalendarDays,
  Dock,
  FileText,
  Globe,
  KeyRound,
  LogOut,
  Menu,
  MessageSquare,
  Store,
  Users,
} from './icons';
import { can } from './authz';
import PassportStamp from '../app/components/passport-stamp';
import type StudioCaptureService from '../app/services/studio-capture';
import type StudioCrumbsService from '../app/services/studio-crumbs';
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

/** The rail is in the system strip (the installed app on the iPhone Duo). */
const inStrip = (chrome: string) => chrome === 'rail';
/** The phone is closed: the menu is then the whole page, and its button has the dock icon. */
const isClosed = (posture: string) => posture.startsWith('closed');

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
 *
 * The app shell is also the shell of the device. On the iPhone Duo outer screen, the installed
 * app has a rail in the system strip: the menu button, the camera (a new cafe capture, on each
 * page) directly under it, and the tabs of the sections at the bottom. On a phone with no strip
 * the menu button and the camera float on the page. On a desktop the shell has none of these:
 * the sidebar has the sections, and the posts page has "New at a cafe".
 */
export default class StudioShell extends Component<Signature> {
  @service declare router: RouterService;
  @service('studio-crumbs') declare crumbs: StudioCrumbsService;
  @service('studio-capture') declare capture: StudioCaptureService;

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
  canCapture = can('create', 'post');

  /** The section of the page that shows: the chosen tab of the rail. None on the other pages. */
  get section(): string {
    return this.content.find((item) => this.isActive(item.route))?.route ?? '';
  }

  toSection = (route: string) => void this.router.transitionTo(route);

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
        @scrollFade={{true}}
        class="studio"
        data-testid="studio-shell"
        as |shell|
      >
        {{! The menu button, at the top of the rail or of the floating controls. }}
        <shell.Toolbar>
          <s.Trigger
            @icon={{if (isClosed shell.posture.posture) Dock Menu}}
            @label="Menu"
          />
        </shell.Toolbar>
        <shell.Sidebar>
          <s.Sidebar
            @collapsible="icon"
            @triggerIcon={{Dock}}
            @triggerLabel="Menu"
          >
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
          {{#if shell.hasToolbar}}
            {{! In the strip the camera is directly under the menu button. Else it floats. }}
            <ShellToolbarItems>
              {{#if this.canCapture}}
                <RailAction
                  @icon={{Camera}}
                  @label="New at a cafe"
                  @push={{if (inStrip shell.chrome) false true}}
                  {{on "click" this.capture.start}}
                />
              {{/if}}
              {{#if (inStrip shell.chrome)}}
                <RailTabs
                  @label="Sections"
                  @value={{this.section}}
                  @onValueChange={{this.toSection}}
                  as |tabs|
                >
                  {{#each this.content as |item|}}
                    <tabs.Tab
                      @value={{item.route}}
                      @icon={{item.icon}}
                      @label={{item.label}}
                    />
                  {{/each}}
                </RailTabs>
              {{/if}}
            </ShellToolbarItems>
            {{! The camera stays in its place while the menu is open. }}
            {{#if this.canCapture}}
              <ShellMenuItems>
                <RailAction
                  @icon={{Camera}}
                  @label="New at a cafe"
                  @push={{false}}
                  {{on "click" this.capture.start}}
                />
              </ShellMenuItems>
            {{/if}}
          {{/if}}
          <header class="studio-topbar" data-testid="studio-topbar">
            <div class="studio-topbar-row">
              {{! With a rail or floating controls, the menu button is there. }}
              {{#unless shell.hasToolbar}}
                <s.Trigger />
              {{/unless}}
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
          <div class="studio-body" data-testid="studio-page">{{yield}}</div>
        </shell.Main>
      </AppShell>
    </SidebarProvider>
  </template>
}
