import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import type Owner from '@ember/owner';
import { registerDestructor } from '@ember/destroyable';
import { on } from '@ember/modifier';
import { fn } from '@ember/helper';
import { LinkTo } from '@ember/routing';
import { Badge, Button, Page, ToggleGroup } from '@ember-joinery/ember';
import InstagramCheck, { type SyncAnswer } from './instagram-check';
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
  /** The post whose Delete was tapped once: the second tap deletes it. */
  @tracked confirming: string | null = null;
  @tracked deleteError = '';

  canDelete = (post: StudioPost) =>
    Boolean(this.args.onDelete) && post.status !== 'published';
  isConfirming = (post: StudioPost) => this.confirming === post.id;

  ask = (post: StudioPost) => {
    this.deleteError = '';
    this.confirming = post.id;
  };

  cancel = () => (this.confirming = null);

  remove = async (post: StudioPost) => {
    this.confirming = null;
    const answer = await this.args.onDelete?.(post.id);
    if (answer && !answer.ok) this.deleteError = answer.message;
  };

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
          {{#if @onNewCapture}}
            <Button {{on "click" @onNewCapture}}>New at a cafe</Button>
          {{/if}}
          {{#if @onNewPost}}
            <Button @variant="outline" {{on "click" @onNewPost}}>New post</Button>
          {{/if}}
          {{#if @onCheckInstagram}}
            <InstagramCheck @onCheck={{@onCheckInstagram}} />
          {{/if}}
        </page.Actions>
      </page.Header>
      <page.Body class="studio-list-body">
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
                {{#if (this.canDelete card.post)}}
                  {{#if (this.isConfirming card.post)}}
                    <span class="studio-post-delete">
                      <Button
                        @variant="destructive"
                        @size="sm"
                        aria-label="Delete {{card.post.title}} for good"
                        {{on "click" (fn this.remove card.post)}}
                      >Delete for good</Button>
                      <Button
                        @variant="ghost"
                        @size="sm"
                        {{on "click" this.cancel}}
                      >Cancel</Button>
                    </span>
                  {{else}}
                    <Button
                      @variant="ghost"
                      @size="sm"
                      class="studio-post-delete"
                      aria-label="Delete {{card.post.title}}"
                      data-testid="studio-post-delete"
                      {{on "click" (fn this.ask card.post)}}
                    >Delete</Button>
                  {{/if}}
                {{/if}}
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
              {{#if @onDelete}}
                <g.Column
                  @id="actions"
                  @label="Actions"
                  @size={{190}}
                  @sortable={{false}}
                >
                  <:cell as |c|>
                    {{#if (this.canDelete c.data)}}
                      {{#if (this.isConfirming c.data)}}
                        <span class="studio-post-delete">
                          <Button
                            @variant="destructive"
                            @size="sm"
                            aria-label="Delete {{c.data.title}} for good"
                            {{on "click" (fn this.remove c.data)}}
                          >Delete for good</Button>
                          <Button
                            @variant="ghost"
                            @size="sm"
                            {{on "click" this.cancel}}
                          >Cancel</Button>
                        </span>
                      {{else}}
                        <Button
                          @variant="ghost"
                          @size="sm"
                          class="studio-post-delete"
                          aria-label="Delete {{c.data.title}}"
                          data-testid="studio-post-delete"
                          {{on "click" (fn this.ask c.data)}}
                        >Delete</Button>
                      {{/if}}
                    {{/if}}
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
