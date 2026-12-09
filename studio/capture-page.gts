import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { fn } from '@ember/helper';
import { on } from '@ember/modifier';
import { LinkTo } from '@ember/routing';
import type Owner from '@ember/owner';
import { buildWaiter } from '@ember/test-waiters';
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
    /** The seconds before the Post step posts on its own. Default 5; 0 posts at once. */
    countdown?: number;
  };
}

/** The ratings, as the cups of the site: the label is what a screen reader says. */
const RATINGS = ['1', '2', '3', '4', '5', '5+'];
const cupsLabel = (r: string) => `${r} ${r === '1' ? 'cup' : 'cups'}`;
/** What the site needs before a publish (server/studio-api.ts). */
const BLOCKERS = ['title', 'cafe', 'rating'];
const TAG = '#worldcoffeetour';

type Step = 'shoot' | 'tell' | 'post';
const STEPS: { id: Step; name: string }[] = [
  { id: 'shoot', name: 'Shoot' },
  { id: 'tell', name: 'Rate and tell' },
  { id: 'post', name: 'Post' },
];

const waiter = buildWaiter('capture-page');

/** The caption with the tour's hashtag: the post always carries it once. */
const tagged = (caption: string) =>
  new RegExp(`${TAG}\\b`, 'i').test(caption)
    ? caption
    : `${caption.trimEnd()} ${TAG}`.trim();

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
  @tracked step: Step = 'shoot';
  /** The seconds left before the post goes out on its own; null when no countdown runs. */
  @tracked countdown: number | null = null;
  @tracked talking = false;
  @tracked talked = 0;
  #queue: Promise<unknown> = Promise.resolve();
  #timer: ReturnType<typeof setTimeout> | undefined;
  #recorder: MediaRecorder | null = null;
  /** The user stopped a countdown: the page does not start another one by itself. */
  #waited = false;

  // The page keeps its own copy of the post: the template keys it by post id (capture.gts).
  constructor(owner: Owner, args: Signature['Args']) {
    super(owner, args);
    this.post = args.post;
    this.caption = args.post.caption;
    this.story = args.post.story ?? '';
    this.rating = args.post.rating ?? '';
    this.published = Boolean(args.post.instagram.media);
  }

  willDestroy() {
    super.willDestroy();
    clearTimeout(this.#timer);
    if (this.#recorder?.state === 'recording') this.#recorder.stop();
  }

  get steps() {
    const at = STEPS.findIndex((s) => s.id === this.step);
    return STEPS.map((s, i) => ({
      ...s,
      current: s.id === this.step,
      go: () => this.goTo(s.id),
      n: i + 1,
      done: i < at,
    }));
  }

  get isShoot() {
    return this.step === 'shoot';
  }

  get isTell() {
    return this.step === 'tell';
  }

  get isPost() {
    return this.step === 'post';
  }

  get cups() {
    const at = RATINGS.indexOf(this.rating);
    return RATINGS.map((r, i) => ({
      value: r,
      label: cupsLabel(r),
      plus: r === '5+',
      full: at >= 0 && i <= at,
    }));
  }

  get cover(): string | null {
    const first = this.post.photos[0];
    if (!first) return null;
    return (first.media_type ?? '').startsWith('video/')
      ? first.poster_url
      : first.url;
  }

  get rated(): string {
    return this.rating ? cupsLabel(this.rating) : 'No rating yet';
  }

  get talkTime(): string {
    return clock(this.talked);
  }

  goTo = (step: Step) => {
    this.stopCountdown();
    this.step = step;
    if (step === 'post' && this.canPublish && !this.#waited)
      this.#startCountdown();
  };

  next = () => {
    const at = STEPS.findIndex((s) => s.id === this.step);
    const following = STEPS[at + 1];
    if (following) this.goTo(following.id);
  };

  #startCountdown() {
    const seconds = this.args.countdown ?? 5;
    if (seconds <= 0) {
      void this.publish();
      return;
    }
    this.countdown = seconds;
    const tick = () => {
      if (this.countdown === null) return;
      if (this.countdown <= 1) {
        this.countdown = null;
        void this.publish();
        return;
      }
      this.countdown -= 1;
      this.#timer = setTimeout(tick, 1000);
    };
    this.#timer = setTimeout(tick, 1000);
  }

  stopCountdown = () => {
    clearTimeout(this.#timer);
    this.countdown = null;
  };

  /** "Wait, let me edit": no post on its own until the user taps Publish. */
  holdOff = () => {
    this.#waited = true;
    this.stopCountdown();
  };

  /** Starts a voice take from the microphone. A second tap ("Stop") ends it. */
  talk = async () => {
    this.message = '';
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      this.message = `The microphone is not available: ${(error as Error).message}`;
      return;
    }
    const type = ['audio/mp4', 'audio/webm'].find((t) =>
      MediaRecorder.isTypeSupported(t),
    );
    const recorder = new MediaRecorder(
      stream,
      type ? { mimeType: type } : undefined,
    );
    const chunks: Blob[] = [];
    const started = Date.now();
    const timer = setInterval(() => {
      this.talked = Math.floor((Date.now() - started) / 1000);
    }, 250);
    recorder.addEventListener('dataavailable', (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    });
    recorder.addEventListener('stop', () => {
      clearInterval(timer);
      for (const track of stream.getTracks()) track.stop();
      this.#recorder = null;
      this.talking = false;
      void this.#spoke(
        new Blob(chunks, { type: recorder.mimeType || type || 'audio/webm' }),
      );
    });
    recorder.start();
    this.#recorder = recorder;
    this.talked = 0;
    this.talking = true;
  };

  stopTalking = () => {
    this.#recorder?.stop();
  };

  /** A voice take: upload it, transcribe what is new, then polish, with no other tap. */
  async #spoke(take: Blob) {
    const token = waiter.beginAsync();
    try {
      this.busy = true;
      this.message = 'Saving your take…';
      if (!this.#took(await this.args.onVoice(take))) return;
      for (const n of this.post.narrations.filter((n) => !n.transcript)) {
        this.message = 'Writing down what you said…';
        if (!this.#took(await this.args.onTranscribe(n.id))) return;
      }
      this.message = '';
      this.busy = false;
      if (this.canPolish) await this.runPolish();
    } finally {
      this.busy = false;
      waiter.endAsync(token);
    }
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
      ...(this.post.photos.length ? [] : ['a photo']),
    ];
  }

  get canPublish(): boolean {
    return !this.busy && !this.published && this.missing.length === 0;
  }

  get status(): string {
    if (this.message) return this.message;
    if (this.countdown !== null)
      return `Posting to Instagram and WCT in ${this.countdown} s.`;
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
      caption: tagged(this.caption),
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
    const token = waiter.beginAsync();
    try {
      await this.#publish();
    } finally {
      waiter.endAsync(token);
    }
  };

  async #publish() {
    this.stopCountdown();
    this.busy = true;
    this.message = 'Saving…';
    const fields = this.#textFields();
    this.caption = fields.caption ?? this.caption;
    if (!this.#took(await this.args.onSave(fields))) {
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
  }

  pickCafe = async (id: string | null) => {
    this.#took(await this.args.onCafe(id));
  };

  newCafe = async (name: string) => {
    this.#took(await this.args.onNewCafe(name));
  };

  <template>
    <section
      class="capture"
      data-step={{this.step}}
      data-testid="studio-capture"
    >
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

      <nav aria-label="Steps">
        <ol class="capture-steps" data-testid="capture-steps">
          {{#each this.steps as |s|}}
            <li>
              <button
                type="button"
                class="capture-step {{if s.done 'is-done'}}"
                aria-current={{if s.current "step"}}
                data-testid={{if s.current "capture-current-step"}}
                {{on "click" s.go}}
              ><span class="capture-step-n" aria-hidden="true">{{s.n}}</span>
                {{s.name}}</button>
            </li>
          {{/each}}
        </ol>
      </nav>

      {{#if this.isShoot}}
        <CameraCapture
          class="capture-camera"
          @facingMode="environment"
          @continuous={{true}}
          @audio={{true}}
          @accept="image/*,video/*"
          @onCapture={{this.photo}}
          @onRecord={{this.clip}}
          @onFiles={{this.files}}
          @name="capture"
        />
      {{/if}}

      {{#unless this.isPost}}
        <ol
          class="capture-strip"
          aria-label="Shots"
          data-testid="capture-strip"
        >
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
      {{/unless}}

      {{#if this.isShoot}}
        <p class="capture-hint">Tap "Take photo" for each shot, or "Record" for
          a clip. "Choose files" adds shots from the phone.</p>
        <Button class="capture-next" {{on "click" this.next}}>Next</Button>
      {{/if}}

      {{#if this.isTell}}
        <section class="capture-sheet" aria-labelledby="capture-how">
          <h2 id="capture-how">How was it?</h2>
          <ToggleGroup
            @type="single"
            @variant="outline"
            @value={{this.rating}}
            @onValueChange={{this.setRating}}
            aria-label="Rating in cups"
            class="capture-cups"
            data-testid="capture-rating"
            as |g|
          >
            {{#each this.cups as |c|}}
              <g.Item
                @value={{c.value}}
                aria-label={{c.label}}
                class="capture-cup {{if c.full 'is-full'}}"
              >
                {{#if c.plus}}5+{{else}}<svg
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  ><path d="M4 9h13v5a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6z" /><path
                      d="M17 11h1.5a2.5 2.5 0 0 1 0 5H17"
                    /><path d="M8 3v3M12 3v3" /></svg>{{/if}}
              </g.Item>
            {{/each}}
          </ToggleGroup>

          <div class="capture-talk">
            {{#if this.talking}}
              <button
                type="button"
                class="capture-mic is-on"
                {{on "click" this.stopTalking}}
              >Stop</button>
              <p class="capture-talking" data-testid="capture-talking">Listening
                ·
                {{this.talkTime}}</p>
            {{else}}
              <button
                type="button"
                class="capture-mic"
                disabled={{this.busy}}
                {{on "click" this.talk}}
              >Talk</button>
              <p class="capture-hint">Tap "Talk" and say how it was. Tap "Stop"
                when you are done.</p>
            {{/if}}
          </div>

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
          {{/if}}

          {{#if this.polish}}
            <p class="capture-hint">Struck out: the words that go. Tap "Keep" to
              put one back.</p>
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
                      >Keep</Button>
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
          <Button
            @variant="outline"
            disabled={{if this.canPolish false true}}
            {{on "click" this.runPolish}}
          >
            Polish my narration
          </Button>
          {{#if this.message}}
            <p role="status" class="capture-hint">{{this.message}}</p>
          {{/if}}
        </section>
        <Button class="capture-next" {{on "click" this.next}}>Next</Button>
      {{/if}}

      {{#if this.isPost}}
        <section class="capture-sheet" aria-labelledby="capture-publish">
          <h2 id="capture-publish">Post</h2>
          {{#if this.cover}}
            <img class="capture-cover" src={{this.cover}} alt="" />
          {{/if}}
          <p class="capture-rated">
            {{this.rated}}
          </p>
          <label class="capture-field">Caption
            <textarea
              rows="4"
              value={{this.caption}}
              {{on "input" this.setCaption}}
            ></textarea>
          </label>
          <p class="capture-hint">The post gets
            {{TAG}}
            if the caption has none.</p>
          <label class="capture-field">Story
            <textarea
              rows="6"
              value={{this.story}}
              {{on "input" this.setStory}}
            ></textarea>
          </label>
          <p role="status" data-testid="capture-status">{{this.status}}</p>
          {{#if this.post.instagram.permalink}}
            <a
              href={{this.post.instagram.permalink}}
              target="_blank"
              rel="noopener noreferrer"
            >See it on Instagram</a>
          {{/if}}
          {{#if this.countdown}}
            <div
              class="capture-countdown"
              aria-hidden="true"
            >{{this.countdown}}</div>
            <Button @variant="outline" {{on "click" this.holdOff}}>Wait, let me
              edit</Button>
          {{else}}
            <Button
              disabled={{if this.canPublish false true}}
              {{on "click" this.publish}}
            >
              Publish to both
            </Button>
            <Button @variant="outline" {{on "click" this.saveText}}>Save the
              text</Button>
          {{/if}}
        </section>
      {{/if}}
    </section>
  </template>
}
