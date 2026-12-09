import Component from '@glimmer/component';
import { on } from '@ember/modifier';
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
// A cafe with no city is an import placeholder, not a real cafe yet.
const placeOf = (post: StudioPost) =>
  post.city ? [post.city, post.country].filter(Boolean).join(', ') : 'No cafe';
const statusOf = (post: StudioPost) => STATUS_LABEL[post.status];
const ratingOf = (post: StudioPost) => post.rating ?? '–';

/** The studio home: the posts, with a filter by status and a search. */
export default class PostsPage extends Component<Signature> {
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
              @label="Place"
              @value={{placeOf}}
              @flex={{1}}
              @minSize={{180}}
            />
            <g.Column
              @id="visited"
              @label="Visited"
              @field="visited"
              @size={{116}}
            />
            <g.Column
              @id="rating"
              @label="Rating"
              @value={{ratingOf}}
              @size={{84}}
            />
            <g.Column
              @id="photos"
              @label="Photos"
              @field="photos"
              @size={{84}}
              @align="end"
            />
            <g.Column
              @id="needs"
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
              @label="Status"
              @value={{statusOf}}
              @size={{110}}
            />
          </LatticeGrid>
        </div>
      </page.Body>
    </Page>
  </template>
}
