import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { fn } from '@ember/helper';
import { on } from '@ember/modifier';
import { LinkTo } from '@ember/routing';
import type Owner from '@ember/owner';
import { Button, CameraCapture, ToggleGroup } from '@ember-joinery/ember';
import CafePicker from './cafe-picker';
import { igTakes } from '../server/ig-publish';
import type { Check, Edit } from '../server/voice-checks';
import type { CafeSummary, PostFields } from '../server/posts-store';
import type { PostResult, StudioPostDetail } from './types';

export type PolishAnswer =
  | {
      ok: true;
      caption: string;
      story: string;
      edits: (Edit & { revertible: boolean })[];
      checks: Check[];
      tone: { sounds_like_joe: boolean; notes: string[] };
    }
  | { ok: false; message: string };

/** One step of the publish: still at work, done, or refused. */
export type PublishAnswer =
  | { ok: true; working: true }
  | { ok: true; post: StudioPostDetail }
  | { ok: false; message: string };

interface Signature {
  Args: {
    post: StudioPostDetail;
    onSearchCafes: (q: string) => Promise<CafeSummary[]>;
    onCafe: (id: string | null) => Promise<PostResult>;
    onNewCafe: (name: string) => Promise<PostResult>;
    /** Uploads a photo or a clip, and records it. */
    onMedia: (file: Blob, kind: 'photo' | 'video') => Promise<PostResult>;
    /** Uploads a voice take, and records it. */
    onVoice: (take: Blob) => Promise<PostResult>;
    onTranscribe: (narrationId: string) => Promise<PostResult>;
    onPolish: () => Promise<PolishAnswer>;
    onSave: (fields: Partial<PostFields>) => Promise<PostResult>;
    onPublish: () => Promise<PublishAnswer>;
    /** The wait between two publish steps. Default 3 s. */
    pollMs?: number;
  };
}

const RATINGS = ['1', '2', '3', '4', '5', '5+'];
/** What the site needs before a publish (server/studio-api.ts). */
const BLOCKERS = ['title', 'cafe', 'rating'];

const slugOf = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const clock = (s: number) =>
  `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const STATUS = {
  uploaded: 'Uploaded',
  transcribed: 'Transcribed',
  failed: 'Failed',
};

/**
 * The cafe capture: the camera takes photos, clips and voice takes; the narration becomes a
 * caption and a story in Joe's voice; one button posts it to Instagram and to the site.
 */
export default class CapturePage extends Component<Signature> {
  @tracked post: StudioPostDetail;
  /** The uploads that are not done yet: one at a time, in order. */
  @tracked uploads: { name: string; failed: boolean; retry: () => void }[] = [];
  @tracked message = '';
  @tracked polish: Extract<PolishAnswer, { ok: true }> | null = null;
  @tracked rejected: number[] = [];
  @tracked caption: string;
  @tracked story: string;
  @tracked rating: string;
  @tracked busy = false;
  @tracked published: boolean;
  #queue: Promise<unknown> = Promise.resolve();

  // The page keeps its own copy of the post: the template keys it by post id (capture.gts).
  constructor(owner: Owner, args: Signature['Args']) {
    super(owner, args);
    this.post = args.post;
    this.caption = args.post.caption;
    this.story = args.post.story ?? '';
    this.rating = args.post.rating ?? '';
    this.published = Boolean(args.post.instagram.media);
  }

  /** The items of the strip, with what Instagram takes (10 at most). */
  get items() {
    let onIg = 0;
    return this.post.photos.map((m, i) => {
      const clip = (m.media_type ?? '').startsWith('video/');
      const ig = igTakes(m) && ++onIg <= 10;
      return {
        label: `${clip ? 'Clip' : 'Photo'} ${i + 1}${ig ? '' : ', site only'}`,
        src: clip ? m.poster_url : m.url,
        clip,
      };
    });
  }

  get counts(): string {
    const clips = this.post.photos.filter((m) =>
      (m.media_type ?? '').startsWith('video/'),
    ).length;
    const photos = this.post.photos.length - clips;
    const takes = this.post.narrations.length;
    return `${photos} photos · ${clips} clips · ${takes} voice ${takes === 1 ? 'take' : 'takes'}`;
  }

  get takes() {
    return this.post.narrations.map((n, i) => ({
      ...n,
      n: i + 1,
      length: n.duration_seconds ? clock(n.duration_seconds) : null,
      state: STATUS[n.status],
      canTranscribe: n.status !== 'transcribed',
    }));
  }

  get canPolish(): boolean {
    return !this.busy && this.post.narrations.some((n) => n.transcript);
  }

  get edits() {
    return (this.polish?.edits ?? []).map((e, i) => ({
      ...e,
      i,
      n: i + 1,
      rejected: this.rejected.includes(i),
    }));
  }

  /** The failed checks and the tone notes of the polish. */
  get notes(): string[] {
    if (!this.polish) return [];
    return [
      ...this.polish.checks.filter((c) => !c.ok).map((c) => c.detail),
      ...this.polish.tone.notes,
    ];
  }

  /** What the site still needs. The title comes from the cafe, and Publish saves the text. */
  get missing(): string[] {
    const cafe = Boolean(this.post.cafe?.name);
    return [
      ...this.post.needs.filter(
        (n) => BLOCKERS.includes(n) && !(n === 'title' && cafe),
      ),
      ...(this.caption.trim() ? [] : ['caption']),
    ];
  }

  get canPublish(): boolean {
    return !this.busy && !this.published && this.missing.length === 0;
  }

  get status(): string {
    if (this.message) return this.message;
    if (this.published)
      return 'Posted to Instagram and to worldcoffeetour.com.';
    if (this.missing.length)
      return `Before you publish, add: ${this.missing.join(', ')}.`;
    return 'Ready to publish. You cannot undo an Instagram post.';
  }

  #took(result: PostResult): boolean {
    if (result.ok) {
      this.post = result.post;
      return true;
    }
    this.message = result.message;
    return false;
  }

  /** Puts an upload in the queue: one at a time, so the strip keeps the order of the shots. */
  #enqueue(name: string, send: () => Promise<PostResult>) {
    const item = {
      name,
      failed: false,
      retry: () => {
        this.uploads = this.uploads.filter((u) => u !== item);
        this.#enqueue(name, send);
      },
    };
    this.uploads = [...this.uploads, item];
    this.#queue = this.#queue.then(async () => {
      const result = await send().catch((error: unknown): PostResult => ({
        ok: false,
        message: (error as Error).message,
      }));
      if (this.#took(result))
        this.uploads = this.uploads.filter((u) => u !== item);
      else
        this.uploads = this.uploads.map((u) =>
          u === item ? { ...u, failed: true } : u,
        );
    });
  }

  photo = (photo: Blob) =>
    this.#enqueue('Photo', () => this.args.onMedia(photo, 'photo'));

  clip = (clip: Blob) =>
    this.#enqueue('Clip', () => this.args.onMedia(clip, 'video'));

  voice = (take: Blob) =>
    this.#enqueue('Voice take', () => this.args.onVoice(take));

  files = (files: File[]) => {
    for (const file of files)
      if (file.type.startsWith('video/')) this.clip(file);
      else this.photo(file);
  };

  transcribe = async (id: string) => {
    this.message = '';
    this.#took(await this.args.onTranscribe(id));
  };

  runPolish = async () => {
    this.busy = true;
    this.message = '';
    const answer = await this.args.onPolish();
    this.busy = false;
    if (!answer.ok) {
      this.message = answer.message;
      return;
    }
    this.polish = answer;
    this.rejected = [];
    this.caption = answer.caption;
    this.story = answer.story;
  };

  /** Puts the spoken words of an edit back in the caption or the story. */
  reject = (i: number) => {
    const edit = this.polish?.edits[i];
    if (!edit) return;
    if (this.caption.includes(edit.after))
      this.caption = this.caption.replace(edit.after, edit.before);
    else this.story = this.story.replace(edit.after, edit.before);
    this.rejected = [...this.rejected, i];
  };

  setCaption = (event: Event) => {
    this.caption = (event.target as HTMLTextAreaElement).value;
  };

  setStory = (event: Event) => {
    this.story = (event.target as HTMLTextAreaElement).value;
  };

  /** A tap on a rating saves it at once. */
  setRating = async (value: string) => {
    if (!value || value === this.rating) return;
    this.rating = value;
    this.message = '';
    this.#took(await this.args.onSave({ rating: value }));
  };

  /** The text, and a title and a slug from the cafe while the post has the capture ones. */
  #textFields(): Partial<PostFields> {
    const cafe = this.post.cafe?.name;
    const fields: Partial<PostFields> = {
      ...(cafe && this.post.title === 'New capture' ? { title: cafe } : {}),
      ...(cafe && this.post.slug.startsWith('capture-')
        ? { slug: `${this.post.visited_on}-${slugOf(cafe)}` }
        : {}),
      caption: this.caption,
      story: this.story,
    };
    return fields;
  }

  saveText = async () => {
    this.message = '';
    if (this.#took(await this.args.onSave(this.#textFields())))
      this.message = 'Saved.';
  };

  publish = async () => {
    this.busy = true;
    this.message = 'Saving…';
    if (!this.#took(await this.args.onSave(this.#textFields()))) {
      this.busy = false;
      return;
    }
    this.message = 'Posting to Instagram…';
    for (;;) {
      const answer = await this.args.onPublish();
      if (!answer.ok) {
        this.message = answer.message;
        break;
      }
      if ('post' in answer) {
        this.post = answer.post;
        this.published = true;
        this.message = '';
        break;
      }
      await wait(this.args.pollMs ?? 3000);
    }
    this.busy = false;
  };

  pickCafe = async (id: string | null) => {
    this.#took(await this.args.onCafe(id));
  };

  newCafe = async (name: string) => {
    this.#took(await this.args.onNewCafe(name));
  };

  <template>
    <section class="capture" data-testid="studio-capture">
      <header class="capture-bar">
        <LinkTo @route="studio.index" class="capture-close">Posts</LinkTo>
        <div class="capture-cafe">
          <CafePicker
            @cafe={{this.post.cafe}}
            @onSearch={{@onSearchCafes}}
            @onPick={{this.pickCafe}}
            @onNew={{this.newCafe}}
          />
        </div>
        <span class="capture-counts">{{this.counts}}</span>
      </header>

      <CameraCapture
        class="capture-camera"
        @facingMode="environment"
        @continuous={{true}}
        @audio={{true}}
        @accept="image/*,video/*"
        @onCapture={{this.photo}}
        @onRecord={{this.clip}}
        @onVoice={{this.voice}}
        @onFiles={{this.files}}
        @name="capture"
      />

      <ol class="capture-strip" aria-label="Shots" data-testid="capture-strip">
        {{#each this.items as |item|}}
          <li aria-label={{item.label}}>
            {{#if item.src}}<img src={{item.src}} alt="" />{{/if}}
            {{#if item.clip}}<span class="capture-badge">Clip</span>{{/if}}
          </li>
        {{/each}}
        {{#each this.uploads as |u|}}
          <li class="capture-pending" aria-label="{{u.name}}, uploading">
            {{#if u.failed}}
              <Button
                @size="sm"
                @variant="outline"
                {{on "click" u.retry}}
              >Retry</Button>
            {{else}}
              <span>…</span>
            {{/if}}
          </li>
        {{/each}}
      </ol>

      <section class="capture-sheet" aria-labelledby="capture-narration">
        <h2 id="capture-narration">Your narration</h2>
        {{#if this.takes.length}}
          <ul class="capture-takes" data-testid="capture-takes">
            {{#each this.takes as |t|}}
              <li>
                <span>Take
                  {{t.n}}{{#if t.length}} · {{t.length}}{{/if}}
                  ·
                  {{t.state}}</span>
                {{#if t.canTranscribe}}
                  <Button
                    @size="sm"
                    @variant="outline"
                    aria-label="Transcribe take {{t.n}}"
                    {{on "click" (fn this.transcribe t.id)}}
                  >Transcribe</Button>
                {{/if}}
              </li>
            {{/each}}
          </ul>
        {{else}}
          <p class="capture-hint">Tap "Record voice" on the camera and talk
            about the visit.</p>
        {{/if}}
        <Button
          disabled={{if this.canPolish false true}}
          {{on "click" this.runPolish}}
        >
          Polish my narration
        </Button>

        {{#if this.polish}}
          <ul class="capture-edits" data-testid="capture-edits">
            {{#each this.edits as |e|}}
              <li class={{if e.rejected "is-rejected"}}>
                <span><s>{{e.before}}</s> → {{e.after}}</span>
                {{#if e.revertible}}
                  {{#unless e.rejected}}
                    <Button
                      @size="sm"
                      @variant="ghost"
                      aria-label="Reject edit {{e.n}}"
                      {{on "click" (fn this.reject e.i)}}
                    >✕</Button>
                  {{/unless}}
                {{/if}}
              </li>
            {{/each}}
          </ul>
          {{#if this.notes.length}}
            <ul class="capture-notes" data-testid="capture-notes">
              {{#each this.notes as |note|}}<li>{{note}}</li>{{/each}}
            </ul>
          {{else}}
            <p class="capture-ok">Tone check: sounds like you.</p>
          {{/if}}
        {{/if}}

        <label class="capture-field">Caption
          <textarea
            rows="4"
            value={{this.caption}}
            {{on "input" this.setCaption}}
          ></textarea>
        </label>
        <label class="capture-field">Story
          <textarea
            rows="6"
            value={{this.story}}
            {{on "input" this.setStory}}
          ></textarea>
        </label>
        <div class="capture-field">
          <span id="capture-rating-label">Rating</span>
          <ToggleGroup
            @type="single"
            @variant="outline"
            @value={{this.rating}}
            @onValueChange={{this.setRating}}
            aria-labelledby="capture-rating-label"
            data-testid="capture-rating"
            as |g|
          >
            {{#each RATINGS as |r|}}
              <g.Item @value={{r}}>{{r}}</g.Item>
            {{/each}}
          </ToggleGroup>
        </div>
        <Button @variant="outline" {{on "click" this.saveText}}>Save the text</Button>
      </section>

      <section class="capture-sheet" aria-labelledby="capture-publish">
        <h2 id="capture-publish">Publish</h2>
        <p role="status" data-testid="capture-status">{{this.status}}</p>
        {{#if this.post.instagram.permalink}}
          <a
            href={{this.post.instagram.permalink}}
            target="_blank"
            rel="noopener noreferrer"
          >See it on Instagram</a>
        {{/if}}
        <Button
          disabled={{if this.canPublish false true}}
          {{on "click" this.publish}}
        >
          Publish to both
        </Button>
      </section>
    </section>
  </template>
}
