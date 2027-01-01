import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import type Owner from '@ember/owner';
import { registerDestructor } from '@ember/destroyable';
import { on } from '@ember/modifier';
import { LinkTo } from '@ember/routing';
import { service } from '@ember/service';
import { modifier } from 'ember-modifier';
import type StudioListsService from '../app/services/studio-lists';
import { Badge, Button, Icon, Page, ToggleGroup } from '@ember-joinery/ember';
import { ChevronRight } from './icons';
import InstagramCheck, { type SyncAnswer } from './instagram-check';
import PostActions from './post-actions';
import { Camera, Plus } from './icons';
import { LatticeGrid } from '@ember-lattice/ember';
import type { StatusFilter, StudioPost, StudioPostList } from './types';
import { cupsOf } from '../app/utils/format';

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
    /** The post that shows beside the list (the open iPhone Duo): its card is marked. */
    selected?: string;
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
const isPost = (id: string, selected?: string) => id === selected;
// A cafe with no city is an import placeholder, not a real cafe yet.
const placeOf = (post: StudioPost) =>
  post.city ? [post.city, post.country].filter(Boolean).join(', ') : 'No cafe';
const statusOf = (post: StudioPost) => STATUS_LABEL[post.status];
const ratingOf = (post: StudioPost) => post.rating ?? '–';
const NARROW = '(max-width: 640px)';

/** The studio home: the posts, with a filter by status and a search. */
export default class PostsPage extends Component<Signature> {
  @service('studio-lists') declare lists: StudioListsService;
  @tracked narrow = false;

  /**
   * Keeps the scroll position of the cards: after Back from a post, the list is at the same
   * place. The box that scrolls is the main area of the shell, or the document.
   */
  keepScroll = modifier((element: HTMLElement) => {
    const box =
      element.closest('.studio-split-list, main') ?? document.scrollingElement;
    if (!box) return;
    box.scrollTop = this.lists.postsScroll;
    // Only while the list is in the document: when a different page takes its place, the box
    // gets short and scrolls, and that scroll can come before this listener goes away.
    const save = () => {
      if (element.isConnected) this.lists.postsScroll = box.scrollTop;
    };
    box.addEventListener('scroll', save, { passive: true });
    return () => box.removeEventListener('scroll', save);
  });
  @tracked deleteError = '';
  /** What the Instagram sync says. */
  @tracked syncMessage = '';

  showSync = (message: string) => (this.syncMessage = message);

  showError = (message: string) => (this.deleteError = message);

  get hasActions() {
    return Boolean(this.args.onDelete || this.args.onArchive);
  }

  constructor(owner: Owner, args: Signature['Args']) {
    super(owner, args);
    this.shown = this.lists.postsShown;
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

  /** How many cards are made now. The others come when the user scrolls near the end. */
  @tracked shown = 30;
  /** The posts that an Archive or a Delete took away, before the server answered. */
  @tracked gone: readonly string[] = [];

  get more(): boolean {
    return this.shown < this.args.list.posts.length;
  }

  /** Makes more cards when the end of the list comes near the screen. */
  grow = modifier((element: HTMLElement) => {
    if (typeof IntersectionObserver === 'undefined') return;
    const watch = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting))
          this.shown = this.lists.postsShown = this.shown + 30;
      },
      { rootMargin: '600px' },
    );
    watch.observe(element);
    return () => watch.disconnect();
  });

  /**
   * Archive and Delete take the card away in the tap. If the server refuses, the card comes
   * back, and the page says why.
   */
  #atOnce = (action: Signature['Args']['onArchive']) => async (id: string) => {
    this.gone = [...this.gone, id];
    const answer = await action!(id);
    if (!answer.ok) this.gone = this.gone.filter((g) => g !== id);
    return answer;
  };

  get archive() {
    return this.args.onArchive && this.#atOnce(this.args.onArchive);
  }

  get remove() {
    return this.args.onDelete && this.#atOnce(this.args.onDelete);
  }

  /** The posts as the cards show them. */
  get cards() {
    return this.args.list.posts
      .filter((post) => !this.gone.includes(post.id))
      .slice(0, this.shown)
      .map((post) => ({
        post,
        meta: [
          placeOf(post),
          post.visited,
          post.rating ? cupsOf(post.rating).replace(' ', '\u00a0') : null,
        ]
          .filter(Boolean)
          // A line break is after the dot, and not between a number and its word.
          .join('\u00a0· '),
        // One line for a post that is not published: its status, and what it still needs.
        line:
          post.status === 'published'
            ? ''
            : [
                statusOf(post),
                ...(post.needs.length
                  ? [`needs ${post.needs.join(', ')}`]
                  : []),
              ].join(' · '),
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
      class="studio-page studio-list-page studio-posts-page"
      data-testid="studio-posts"
      as |page|
    >
      <page.Header>
        <page.Title>Posts
          {{#if this.asCards}}
            <span class="studio-title-count">{{@list.counts.all}}</span>
          {{/if}}</page.Title>
        <page.Description>Each post is a stop on the tour. A draft shows on the
          globe after you publish it.</page.Description>
        <page.Actions data-testid="studio-posts-actions">
          {{!
            "New post" and "New at a cafe" show only on a desktop (studio.css). On the other
            devices the camera of the studio shell starts a capture.
          }}
          {{#if @onNewPost}}
            <Button
              @variant="outline"
              type="button"
              class="studio-desktop-action"
              {{on "click" @onNewPost}}
            ><Icon @icon={{Plus}} />New post</Button>
          {{/if}}
          {{#if @onCheckInstagram}}
            <InstagramCheck
              @onCheck={{@onCheckInstagram}}
              @onMessage={{this.showSync}}
            />
          {{/if}}
          {{#if @onNewCapture}}
            <Button
              type="button"
              class="studio-desktop-action"
              {{on "click" @onNewCapture}}
            ><Icon @icon={{Camera}} />New at a cafe</Button>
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
              <g.Item @value={{s.value}} class="studio-status-chip">{{s.label}}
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
            {{this.keepScroll}}
          >
            {{#each this.cards as |card|}}
              <li class="studio-post-card">
                <div class="studio-post-swipe">
                  <LinkTo
                    @route="studio.post"
                    @model={{card.post.id}}
                    class="studio-post-card-link"
                    aria-current={{if (isPost card.post.id @selected) "true"}}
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
                      {{#if card.line}}
                        <span class="studio-post-card-line">{{card.line}}</span>
                      {{/if}}
                    </span>
                    <Icon @icon={{ChevronRight}} class="studio-post-card-go" />
                  </LinkTo>
                  <PostActions
                    @post={{card.post}}
                    @onArchive={{this.archive}}
                    @onDelete={{this.remove}}
                    @onError={{this.showError}}
                  />
                </div>
              </li>
            {{/each}}
          </ul>
          {{#if this.more}}
            <span class="studio-more" aria-hidden="true" {{this.grow}}></span>
          {{/if}}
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
