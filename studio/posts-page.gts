import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import type Owner from '@ember/owner';
import { registerDestructor } from '@ember/destroyable';
import { on } from '@ember/modifier';
import { LinkTo } from '@ember/routing';
import {
  Badge,
  Page,
  RailAction,
  RailGroup,
  ShellMenuItems,
  ShellToolbarItems,
  ToggleGroup,
} from '@ember-joinery/ember';
import InstagramCheck, { type SyncAnswer } from './instagram-check';
import PostActions from './post-actions';
import { Camera, Plus } from './icons';
import { LatticeGrid } from '@ember-lattice/ember';
import type { StatusFilter, StudioPost, StudioPostList } from './types';

interface Signature {
  Args: {
    list: StudioPostList;
    status: StatusFilter;
    query: string;
    onStatus: (status: StatusFilter) => void;
    onSearch: (query: string) => void;
    /** Runs the Instagram sync: the header action. */
    onCheckInstagram?: () => Promise<SyncAnswer>;
    /** Starts a cafe capture: the header action. */
    onNewCapture?: () => void;
    /** Makes a draft with no capture, and opens its editor: the header action. */
    onNewPost?: () => void;
    /** Archives a post. Without it, no Archive. */
    onArchive?: (
      id: string,
    ) => Promise<{ ok: true } | { ok: false; message: string }>;
    /** Deletes a post. Without it, no Delete. The server refuses a published post. */
    onDelete?: (
      id: string,
    ) => Promise<{ ok: true } | { ok: false; message: string }>;
    /** Cards (a phone) or the table. Default: cards on a screen 640 px wide or less. */
    layout?: 'cards' | 'table';
  };
}

const STATUSES: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'draft', label: 'Drafts' },
  { value: 'published', label: 'Published' },
  { value: 'archived', label: 'Archived' },
];

export const STATUS_LABEL = {
  draft: 'Draft',
  published: 'Published',
  archived: 'Archived',
} as const;

const idOf = (post: StudioPost) => post.id;
const eqStatus = (a: string, b: string) => a === b;
// A cafe with no city is an import placeholder, not a real cafe yet.
const placeOf = (post: StudioPost) =>
  post.city ? [post.city, post.country].filter(Boolean).join(', ') : 'No cafe';
const statusOf = (post: StudioPost) => STATUS_LABEL[post.status];
const ratingOf = (post: StudioPost) => post.rating ?? '–';
const NARROW = '(max-width: 640px)';

/** The studio home: the posts, with a filter by status and a search. */
export default class PostsPage extends Component<Signature> {
  @tracked narrow = false;
  @tracked deleteError = '';
  /** What the Instagram sync says. */
  @tracked syncMessage = '';

  showSync = (message: string) => (this.syncMessage = message);

  get hasGroup() {
    return Boolean(this.args.onNewPost || this.args.onCheckInstagram);
  }

  showError = (message: string) => (this.deleteError = message);

  get hasActions() {
    return Boolean(this.args.onDelete || this.args.onArchive);
  }

  constructor(owner: Owner, args: Signature['Args']) {
    super(owner, args);
    if (typeof matchMedia === 'undefined') return;
    const query = matchMedia(NARROW);
    this.narrow = query.matches;
    const change = (event: MediaQueryListEvent) =>
      (this.narrow = event.matches);
    query.addEventListener('change', change);
    registerDestructor(this, () => query.removeEventListener('change', change));
  }

  get asCards(): boolean {
    return (this.args.layout ?? (this.narrow ? 'cards' : 'table')) === 'cards';
  }

  /** The posts as the cards show them. */
  get cards() {
    return this.args.list.posts.map((post) => ({
      post,
      meta: [
        placeOf(post),
        post.visited,
        post.rating
          ? `${post.rating} ${post.rating === '1' ? 'cup' : 'cups'}`
          : null,
      ]
        .filter(Boolean)
        .join(' · '),
      status: statusOf(post),
    }));
  }

  get statuses() {
    return STATUSES.map((s) => ({
      ...s,
      count: this.args.list.counts[s.value],
    }));
  }

  pick = (value: string) => {
    const status = STATUSES.find((s) => s.value === value)?.value;
    if (status) this.args.onStatus(status);
  };

  search = (event: Event) =>
    this.args.onSearch((event.target as HTMLInputElement).value);

  <template>
    <Page
      class="studio-page studio-list-page"
      data-testid="studio-posts"
      as |page|
    >
      <page.Header>
        <page.Title>Posts</page.Title>
        <page.Description>Each post is a stop on the tour. A draft shows on the
          globe after you publish it.</page.Description>
        <page.Actions data-testid="studio-posts-actions">
          {{! In the rail of the shell where the device has one, else here. }}
          <ShellToolbarItems>
            {{#if this.hasGroup}}
              <RailGroup @label="Posts" as |group|>
                {{#if @onNewPost}}
                  <group.Button
                    @icon={{Plus}}
                    @label="New post"
                    {{on "click" @onNewPost}}
                  />
                {{/if}}
                {{#if @onCheckInstagram}}
                  <InstagramCheck
                    @button={{group.Button}}
                    @onCheck={{@onCheckInstagram}}
                    @onMessage={{this.showSync}}
                  />
                {{/if}}
              </RailGroup>
            {{/if}}
            {{#if @onNewCapture}}
              <RailAction
                @icon={{Camera}}
                @label="New at a cafe"
                {{on "click" @onNewCapture}}
              />
            {{/if}}
          </ShellToolbarItems>
          {{! The main action stays in the rail while the menu of the shell is open. }}
          {{#if @onNewCapture}}
            <ShellMenuItems>
              <RailAction
                @icon={{Camera}}
                @label="New at a cafe"
                {{on "click" @onNewCapture}}
              />
            </ShellMenuItems>
          {{/if}}
        </page.Actions>
      </page.Header>
      <page.Body class="studio-list-body">
        <p
          role="status"
          class="studio-message"
          data-testid="instagram-message"
        >{{this.syncMessage}}</p>
        <div class="studio-toolbar">
          <input
            class="studio-search"
            type="search"
            aria-label="Search posts"
            placeholder="Search posts, captions, cities"
            value={{@query}}
            {{on "input" this.search}}
          />
          <ToggleGroup
            @spacing={{0}}
            class="studio-status"
            @type="single"
            @variant="outline"
            @value={{@status}}
            @onValueChange={{this.pick}}
            aria-label="Status"
            data-testid="studio-status"
            as |g|
          >
            {{#each this.statuses as |s|}}
              <g.Item @value={{s.value}}>{{s.label}}
                <span class="muted">{{s.count}}</span></g.Item>
            {{/each}}
          </ToggleGroup>
        </div>
        {{#if this.deleteError}}
          <p class="studio-error" role="alert">{{this.deleteError}}</p>
        {{/if}}
        {{#if this.asCards}}
          <ul
            class="studio-post-cards"
            aria-label="Posts"
            data-testid="studio-post-cards"
          >
            {{#each this.cards as |card|}}
              <li class="studio-post-card">
                <LinkTo
                  @route="studio.post"
                  @model={{card.post.id}}
                  class="studio-post-card-link"
                >
                  {{#if card.post.cover}}
                    <img
                      class="studio-post-card-thumb"
                      src={{card.post.cover}}
                      alt=""
                      loading="lazy"
                    />
                  {{else}}
                    <span
                      class="studio-post-card-thumb is-empty"
                      aria-hidden="true"
                    ></span>
                  {{/if}}
                  <span class="studio-post-card-body">
                    <strong
                      class="studio-post-card-title"
                    >{{card.post.title}}</strong>
                    <span class="studio-post-card-meta">{{card.meta}}</span>
                    <span class="studio-post-card-tags">
                      <Badge
                        @variant={{if
                          (eqStatus card.post.status "published")
                          "default"
                          "outline"
                        }}
                      >{{card.status}}</Badge>
                      {{#if card.post.needs.length}}
                        <span class="studio-post-card-needs">Needs
                          {{#each card.post.needs as |need|}}<Badge
                              @variant="secondary"
                            >{{need}}</Badge>
                          {{/each}}</span>
                      {{/if}}
                    </span>
                  </span>
                </LinkTo>
                <PostActions
                  @post={{card.post}}
                  @onArchive={{@onArchive}}
                  @onDelete={{@onDelete}}
                  @onError={{this.showError}}
                />
              </li>
            {{/each}}
          </ul>
        {{else}}
          <div class="studio-grid">
            <LatticeGrid
              @data={{@list.posts}}
              @label="Posts"
              @getRowId={{idOf}}
              @rowHeight={{64}}
              as |g|
            >
              <g.Column
                @id="cover"
                @label="Photo"
                @size={{72}}
                @sortable={{false}}
                @pinned="start"
              >
                <:cell as |c|>
                  {{#if c.data.cover}}
                    <img
                      class="studio-thumb"
                      src={{c.data.cover}}
                      alt=""
                      loading="lazy"
                    />
                  {{/if}}
                </:cell>
              </g.Column>
              <g.Column
                @id="title"
                @resizable={{true}}
                @label="Title"
                @field="title"
                @flex={{2}}
                @minSize={{260}}
                @pinned="start"
              >
                <:cell as |c|>
                  <LinkTo
                    @route="studio.post"
                    @model={{c.data.id}}
                  >{{c.data.title}}</LinkTo>
                </:cell>
              </g.Column>
              <g.Column
                @id="place"
                @resizable={{true}}
                @label="Place"
                @value={{placeOf}}
                @flex={{1}}
                @minSize={{180}}
              />
              <g.Column
                @id="visited"
                @resizable={{true}}
                @label="Visited"
                @field="visited"
                @size={{116}}
              />
              <g.Column
                @id="rating"
                @resizable={{true}}
                @label="Rating"
                @value={{ratingOf}}
                @size={{84}}
              />
              <g.Column
                @id="photos"
                @resizable={{true}}
                @label="Photos"
                @field="photos"
                @size={{84}}
                @align="end"
              />
              <g.Column
                @id="needs"
                @resizable={{true}}
                @label="Needs"
                @flex={{1}}
                @minSize={{190}}
                @sortable={{false}}
              >
                <:cell as |c|>
                  {{#each c.data.needs as |need|}}<Badge
                      @variant="secondary"
                    >{{need}}</Badge>
                  {{/each}}
                </:cell>
              </g.Column>
              <g.Column
                @id="status"
                @resizable={{true}}
                @label="Status"
                @value={{statusOf}}
                @size={{110}}
              />
              {{#if this.hasActions}}
                <g.Column
                  @id="actions"
                  @label="Actions"
                  @size={{168}}
                  @sortable={{false}}
                  @pinned="end"
                >
                  <:cell as |c|>
                    <PostActions
                      @post={{c.data}}
                      @onArchive={{@onArchive}}
                      @onDelete={{@onDelete}}
                      @onError={{this.showError}}
                    />
                  </:cell>
                </g.Column>
              {{/if}}
            </LatticeGrid>
          </div>
        {{/if}}
      </page.Body>
    </Page>
  </template>
}
