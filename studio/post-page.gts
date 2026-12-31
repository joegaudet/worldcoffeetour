import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { fn } from '@ember/helper';
import { on } from '@ember/modifier';
import { service } from '@ember/service';
import { isDestroying, registerDestructor } from '@ember/destroyable';
import type RouterService from '@ember/routing/router-service';
import type Transition from '@ember/routing/transition';
import { modifier } from 'ember-modifier';
import type Owner from '@ember/owner';
import { Badge, Button, Icon } from '@ember-joinery/ember';
import StudioCrumbs from './studio-crumbs';
import { SchemaForm } from '@ember-formwright/json-schema';
import postSchema from '../app/schema/post.json';
import type {
  CafeSummary,
  PostFields,
  PostStatus,
} from '../server/posts-store';
import CafePicker from './cafe-picker';
import PhotosPanel, { photoProblem } from './photos-panel';
import StoryEditor from './story-editor';
import Dictate from './dictate';
import type { DirectAnswer } from './capture-page';
import { STATUS_LABEL } from './posts-page';
import type { PostResult, StudioPostDetail } from './types';
import type StudioCrumbsService from '../app/services/studio-crumbs';
import {
  Archive,
  ChevronLeft,
  ExternalLink,
  ImagePlus,
  Mic,
  Pencil,
  Send,
  Trash2,
  Undo2,
} from './icons';

interface Signature {
  Args: {
    post: StudioPostDetail;
    onSave: (fields: PostFields) => Promise<PostResult>;
    onStatus: (to: PostStatus) => Promise<PostResult>;
    onSearchCafes: (q: string) => Promise<CafeSummary[]>;
    /** Gives the post this cafe, or none. */
    onCafe: (cafeId: string | null) => Promise<PostResult>;
    /** Makes a cafe with this name and gives it to the post. */
    onNewCafe: (name: string) => Promise<PostResult>;
    onUploadPhoto: (file: File) => Promise<PostResult>;
    onPhotoCaption: (id: string, caption: string) => Promise<PostResult>;
    onPhotoOrder: (ids: string[]) => Promise<PostResult>;
    onRemovePhoto: (id: string) => Promise<PostResult>;
    /** Deletes the post (a draft or an archived post). Without it, no Delete. */
    onDelete?: () => Promise<{ ok: true } | { ok: false; message: string }>;
    /**
     * The review of the post (a phone) or its form. Default: the review on a screen 640 px
     * wide or less. The form is then the next page, after Edit.
     */
    layout?: 'review' | 'form';
    /**
     * The post is beside the posts list (the open iPhone Duo): the rail has no Back, and the
     * form has a button that goes to the review.
     */
    pane?: boolean;
    /** The page after the review that shows: the form, or the form at its photos. */
    editing?: string;
    /** Called with `form` or `photos` to show the form, and with nothing to show the review. */
    onEdit?: (what: string) => void;
    /** Opens the Talk step of the capture of this post: dictation, and the interview. */
    onInterview?: () => void;
    /** Turns a recording into text. With it, each long text field has a microphone. */
    onSpeech?: (take: Blob) => Promise<DirectAnswer>;
  };
}

const POSTS = [{ label: 'Posts', route: 'studio.index' }];

/** The status buttons of each status: the label and the status that it asks for. */
const ACTIONS: Record<
  PostStatus,
  { label: string; to: PostStatus; icon: typeof Send }[]
> = {
  draft: [
    { label: 'Publish', to: 'published', icon: Send },
    { label: 'Archive', to: 'archived', icon: Archive },
  ],
  published: [
    { label: 'Unpublish', to: 'draft', icon: Undo2 },
    { label: 'Archive', to: 'archived', icon: Archive },
  ],
  archived: [{ label: 'Restore as draft', to: 'draft', icon: Undo2 }],
};
const DONE: Record<PostStatus, string> = {
  draft: 'Back in drafts.',
  published: 'Published.',
  archived: 'Archived.',
};
/** Without these, a post cannot be on the globe (server/studio-api.ts). */
const BLOCKERS = ['title', 'cafe', 'rating'];

type Model = Record<string, unknown>;

const isPublish = (to: PostStatus) => to === 'published';
const NARROW = '(max-width: 640px)';
const LEAVE = 'You have unsaved changes. Leave without saving?';

/** The form model of a post: the fields of app/schema/post.json. */
const modelOf = (post: StudioPostDetail): Model => ({
  title: post.title,
  slug: post.slug,
  visited_on: post.visited_on,
  caption: post.caption,
  // The JSON Schema check refuses a key with no value: an unset field has no key.
  ...(post.rating ? { rating: post.rating } : {}),
  ...(post.story ? { story: post.story } : {}),
  ...(post.tasting ? { tasting: { ...post.tasting } } : {}),
});

/** The fields to save. A rating, a story or a tasting that was never set stays out. */
export function fieldsOf(model: Model): PostFields {
  const text = (key: string) =>
    typeof model[key] === 'string' ? model[key] : undefined;
  const tasting = Object.fromEntries(
    Object.entries(
      (model['tasting'] as Record<string, unknown> | undefined) ?? {},
    ).filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === 'string' && entry[1] !== '',
    ),
  );
  const rating = text('rating');
  const story = text('story');
  return {
    title: text('title') ?? '',
    slug: text('slug') ?? '',
    visited_on: text('visited_on') ?? '',
    ...(rating ? { rating } : {}),
    caption: text('caption') ?? '',
    ...(story === undefined ? {} : { story }),
    ...(Object.keys(tasting).length ? { tasting } : {}),
  };
}

/** One post in the studio: the form, the story in the Dovetail editor, and the status. */
export default class PostPage extends Component<Signature> {
  @service declare router: RouterService;
  @service('studio-crumbs') declare crumbs: StudioCrumbsService;
  readonly #width = matchMedia(NARROW);
  @tracked narrow = this.#width.matches;
  @tracked post: StudioPostDetail;
  /** The state of the Formwright form: it knows if a field changed since the last save. */
  form: { state: { isDirty: boolean; model: Model } } | undefined;
  @tracked model: Model;
  @tracked message = '';
  @tracked busy = false;

  constructor(owner: Owner, args: Signature['Args']) {
    super(owner, args);
    this.post = args.post;
    this.model = modelOf(args.post);
    // A change that is not saved: the browser asks before a reload or a close of the tab, and
    // the page asks before a route change.
    const unload = (event: BeforeUnloadEvent) => {
      if (this.dirty) event.preventDefault();
    };
    const routeChange = (transition: Transition) => {
      if (this.dirty && !transition.isAborted && !window.confirm(LEAVE))
        transition.abort();
    };
    // A fold or a turn of the phone changes the width. The review would close the form, so a form
    // with changes stays.
    const width = () => {
      if (!this.dirty) this.narrow = this.#width.matches;
    };
    this.#width.addEventListener('change', width);
    window.addEventListener('beforeunload', unload);
    this.router.on('routeWillChange', routeChange);
    registerDestructor(this, () => {
      this.#width.removeEventListener('change', width);
      window.removeEventListener('beforeunload', unload);
      this.router.off('routeWillChange', routeChange);
    });
  }

  /** A phone shows the review first. */
  get staged(): boolean {
    return (this.args.layout ?? (this.narrow ? 'review' : 'form')) === 'review';
  }

  /** The form beside the list: it has its own way back to the review. */
  get paneForm(): boolean {
    return Boolean(this.args.pane) && this.staged && !this.reviewing;
  }

  get reviewing(): boolean {
    return this.staged && !this.args.editing;
  }

  /** The first photo, or the still of the first clip. */
  get cover(): string | null {
    const first = this.post.photos[0];
    return first ? (first.poster_url ?? first.url) : null;
  }

  /** The place, the rating and the day of the visit, in one line. */
  get place(): string {
    const { cafe, rating, visited_on } = this.post;
    return [
      cafe?.city
        ? [cafe.city, cafe.country].filter(Boolean).join(', ')
        : 'No cafe',
      rating ? `${rating} ${rating === '1' ? 'cup' : 'cups'}` : null,
      visited_on,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  get needsLine(): string {
    return this.post.needs.join(', ');
  }

  edit = () => this.args.onEdit?.('form');
  editPhotos = () => this.args.onEdit?.('photos');
  interview = () => this.args.onInterview?.();
  get canInterview(): boolean {
    return Boolean(this.args.onInterview) && this.post.can.update;
  }

  speech = (take: Blob): Promise<DirectAnswer> =>
    this.args.onSpeech?.(take) ??
    Promise.resolve({
      ok: false,
      message: 'Dictation is off on this server.',
    });

  toReview = () => {
    if (this.dirty && !window.confirm(LEAVE)) return;
    this.args.onEdit?.('');
  };
  toPosts = () => void this.router.transitionTo('studio.index');

  /**
   * The way back, for the Back button of the rail: from the review to the posts, and from the
   * form to the review. A desktop has the crumbs, and no Back.
   */
  way = modifier((_element: Element, [reviewing]: [boolean]) => {
    const back = reviewing
      ? { label: 'Back to Posts', go: this.toPosts }
      : { label: `Back to ${this.post.title}`, go: this.toReview };
    // Each page of the post starts at its top.
    const box =
      _element.closest('.studio-split-detail, main') ??
      document.scrollingElement;
    if (box && this.args.editing !== 'photos') box.scrollTop = 0;
    // After the render: the shell read the way back in this render.
    const later = (change: () => void) =>
      void Promise.resolve().then(() => {
        if (!isDestroying(this.crumbs)) change();
      });
    if (this.args.pane) return;
    later(() => (this.crumbs.back = back));
    return () =>
      later(() => {
        if (this.crumbs.back === back) this.crumbs.back = null;
      });
  });

  /** After Photos of the review, the form shows at its photos. */
  atPhotos = modifier((element: Element, [editing]: [string | undefined]) => {
    if (editing === 'photos') element.scrollIntoView({ block: 'start' });
  });

  get dirty(): boolean {
    return !this.busy && (this.form?.state.isDirty ?? false);
  }

  keepForm = modifier((_element: Element, [form]: [unknown]) => {
    this.form = form as PostPage['form'];
  });

  get statusLabel() {
    return STATUS_LABEL[this.post.status];
  }

  /** The status buttons that the user can use: the server checks again. */
  get actions() {
    const { update, publish } = this.post.can;
    return ACTIONS[this.post.status].filter((a) =>
      isPublish(a.to) ? publish : update,
    );
  }

  get blocked(): boolean {
    return this.post.needs.some((n) => BLOCKERS.includes(n));
  }

  /** The address of the post on the site, after its first publish. */
  get siteUrl(): string | null {
    return this.post.status === 'published'
      ? `/coffee/${this.post.slug}/`
      : null;
  }

  isBlocked = (to: PostStatus) => to === 'published' && this.blocked;

  #show(result: PostResult, done: string) {
    if (result.ok) {
      this.post = result.post;
      this.model = modelOf(result.post);
      this.message = done;
    } else {
      this.message = result.message;
    }
  }

  submit = async (model: object) => {
    this.busy = true;
    try {
      this.#show(await this.args.onSave(fieldsOf(model as Model)), 'Saved.');
    } finally {
      this.busy = false;
    }
  };

  /**
   * A cafe or photo change saves at once. It keeps the form as it is: its changes are not saved
   * yet.
   */
  #apply = async (result: Promise<PostResult>, done: string) => {
    const answer = await result;
    if (answer.ok) this.post = answer.post;
    this.message = answer.ok ? done : answer.message;
  };

  pickCafe = (id: string | null) =>
    this.#apply(this.args.onCafe(id), id ? 'Cafe saved.' : 'Cafe removed.');

  newCafe = (name: string) =>
    this.#apply(
      this.args.onNewCafe(name),
      'Cafe added. Edit the cafe to put it on the map.',
    );

  orderPhotos = (ids: string[]) =>
    this.#apply(this.args.onPhotoOrder(ids), 'New order saved.');

  captionPhoto = (id: string, caption: string) =>
    this.#apply(this.args.onPhotoCaption(id, caption), 'Caption saved.');

  removePhoto = (id: string) =>
    this.#apply(this.args.onRemovePhoto(id), 'Photo deleted.');

  /** Uploads the photos one at a time. A refused file does not stop the others. */
  uploadPhotos = async (files: File[]) => {
    const problems: string[] = [];
    const good: File[] = [];
    for (const file of files) {
      const problem = photoProblem(file);
      if (problem) problems.push(problem);
      else good.push(file);
    }
    let added = 0;
    for (const file of good) {
      this.message = `Uploading ${file.name} (${added + 1} of ${good.length})…`;
      const answer = await this.args.onUploadPhoto(file);
      if (answer.ok) {
        this.post = answer.post;
        added++;
      } else problems.push(`${file.name}: ${answer.message}`);
    }
    this.message = [
      ...(added ? [`Added ${added} of ${files.length} photos.`] : []),
      ...problems,
    ].join(' ');
  };

  /** The first tap on Delete asks; the second deletes. */
  @tracked confirming = false;

  get canDelete(): boolean {
    return (
      Boolean(this.args.onDelete) &&
      this.post.can.delete &&
      this.post.status !== 'published'
    );
  }

  remove = async () => {
    if (!this.args.onDelete) return;
    if (!this.confirming) {
      this.confirming = true;
      return;
    }
    this.busy = true;
    try {
      const answer = await this.args.onDelete();
      if (!answer.ok) {
        this.message = answer.message;
        this.confirming = false;
      }
    } finally {
      this.busy = false;
    }
  };

  change = async (to: PostStatus) => {
    this.confirming = false;
    // The answer to a new status fills the form again, so the changes go to the server first.
    const changes = this.dirty ? fieldsOf(this.form!.state.model) : null;
    this.busy = true;
    try {
      if (changes) {
        const saved = await this.args.onSave(changes);
        if (!saved.ok) return this.#show(saved, '');
      }
      this.#show(await this.args.onStatus(to), DONE[to]);
    } finally {
      this.busy = false;
    }
  };

  <template>
    {{#if this.staged}}
      <span hidden {{this.way this.reviewing}}></span>
    {{/if}}
    {{#if this.reviewing}}
      <article class="studio-post studio-review" data-testid="studio-post">
        {{#if this.cover}}
          <img class="studio-review-cover" src={{this.cover}} alt="" />
        {{else}}
          <span class="studio-review-cover is-empty" aria-hidden="true"></span>
        {{/if}}
        <p class="studio-post-meta">
          <Badge
            @variant={{if this.siteUrl "default" "outline"}}
            data-testid="post-status"
          >{{this.statusLabel}}</Badge>
          {{#if this.siteUrl}}
            <a
              href={{this.siteUrl}}
              target="_blank"
              rel="noopener noreferrer"
            ><Icon @icon={{ExternalLink}} />View on the site</a>
          {{/if}}
        </p>
        <h1 class="display">{{this.post.title}}</h1>
        <div class="studio-review-body" data-testid="post-review">
          <p class="studio-review-place">{{this.place}}</p>
          {{#if this.post.needs.length}}
            <p class="studio-review-needs">Needs {{this.needsLine}}</p>
          {{/if}}
          <h2>Caption</h2>
          <p>{{this.post.caption}}</p>
          {{#if this.post.story}}
            <h2>Story</h2>
            <p class="studio-review-story">{{this.post.story}}</p>
          {{/if}}
        </div>
        <p role="status" class="studio-message">{{this.message}}</p>
        {{#if this.post.can.update}}
          <div class="studio-review-actions">
            <Button
              type="button"
              class="studio-review-action"
              {{on "click" this.edit}}
            ><Icon @icon={{Pencil}} />Edit</Button>
            <Button
              @variant="outline"
              type="button"
              class="studio-review-action"
              {{on "click" this.editPhotos}}
            ><Icon @icon={{ImagePlus}} />Photos</Button>
            {{#if @onInterview}}
              <Button
                @variant="outline"
                type="button"
                class="studio-review-action"
                {{on "click" this.interview}}
              ><Icon @icon={{Mic}} />Interview</Button>
            {{/if}}
          </div>
        {{/if}}
      </article>
    {{else}}
      <article class="studio-post" data-testid="studio-post">
        {{#if this.paneForm}}
          <Button
            @variant="ghost"
            type="button"
            class="studio-pane-back"
            {{on "click" this.toReview}}
          ><Icon @icon={{ChevronLeft}} />Review</Button>
        {{/if}}
        <header class="studio-post-head">
          <StudioCrumbs @trail={{POSTS}} @page={{this.post.title}} />
          <h1 class="display">{{this.post.title}}</h1>
          <p class="studio-post-meta">
            <Badge
              @variant="outline"
              data-testid="post-status"
            >{{this.statusLabel}}</Badge>
            {{#if this.siteUrl}}
              <a
                href={{this.siteUrl}}
                target="_blank"
                rel="noopener noreferrer"
              ><Icon @icon={{ExternalLink}} />View on the site</a>
            {{/if}}
          </p>
          <ul class="studio-needs" data-testid="post-needs" aria-label="Needs">
            {{#each this.post.needs as |need|}}
              <li><Badge @variant="secondary">{{need}}</Badge></li>
            {{/each}}
          </ul>
          <div class="studio-post-actions" data-testid="post-actions">
            {{#each this.actions as |a|}}
              <Button
                @variant={{if (isPublish a.to) "default" "outline"}}
                disabled={{if this.busy true (this.isBlocked a.to)}}
                {{on "click" (fn this.change a.to)}}
              ><Icon @icon={{a.icon}} />{{a.label}}</Button>
            {{/each}}
            {{#if this.canDelete}}
              <Button
                @variant={{if this.confirming "destructive" "ghost"}}
                disabled={{this.busy}}
                {{on "click" this.remove}}
              ><Icon @icon={{Trash2}} />{{if
                  this.confirming
                  "Delete for good"
                  "Delete"
                }}</Button>
            {{/if}}
          </div>
          {{#if this.canInterview}}
            <Button
              @variant="outline"
              type="button"
              class="studio-post-interview"
              {{on "click" this.interview}}
            ><Icon @icon={{Mic}} />Dictate, or let Claude interview you</Button>
          {{/if}}
          {{#unless this.post.can.update}}
            <p class="muted studio-hint" data-testid="post-read-only">You can
              read this post. Only its author or an owner can change it.</p>
          {{/unless}}
          {{#if this.blocked}}
            <p class="muted studio-hint">To publish, add a title, a rating, and
              a cafe with a pin, a city, a country and a continent.</p>
          {{/if}}
          <p role="status" class="studio-message">{{this.message}}</p>
        </header>

        <div class="studio-post-body">
          <Dictate @onSpeech={{this.speech}}>
            <SchemaForm
              @schema={{postSchema}}
              @model={{this.model}}
              @submitText="Save"
              @onSubmit={{this.submit}}
              @disabled={{this.busy}}
              @readonly={{if this.post.can.update false true}}
              @noSubmit={{if this.post.can.update false true}}
              class="studio-form"
              as |s form|
            >
              <s.Field @for="story" @label="Story" @control={{StoryEditor}} />
              <span hidden {{this.keepForm form}}></span>
            </SchemaForm>
          </Dictate>

          {{#if this.post.can.update}}
            <aside class="studio-post-side" {{this.atPhotos @editing}}>
              <CafePicker
                @cafe={{this.post.cafe}}
                @onSearch={{@onSearchCafes}}
                @onPick={{this.pickCafe}}
                @onNew={{this.newCafe}}
              />
              <PhotosPanel
                @photos={{this.post.photos}}
                @onOrder={{this.orderPhotos}}
                @onCaption={{this.captionPhoto}}
                @onRemove={{this.removePhoto}}
                @onUpload={{this.uploadPhotos}}
              />
            </aside>
          {{/if}}
        </div>
      </article>
    {{/if}}
  </template>
}
