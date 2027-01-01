import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { on } from '@ember/modifier';
import { modifier } from 'ember-modifier';
import { waitForPromise } from '@ember/test-waiters';
import { service } from '@ember/service';
import type Store from 'worldcoffeetour/services/store';
import { api } from 'worldcoffeetour/utils/api';
import { countOf } from 'worldcoffeetour/utils/format';
import Glyph from './glyph';

interface Comment {
  id: string;
  name: string;
  body: string;
  createdAt: string;
  state?: 'pending';
}

interface Signature {
  Args: { stop: { slug: string; title: string } };
}

const MAX = 1000;
const draftKey = (slug: string) => `wct-draft-${slug}`;
const isEmpty = (comments: Comment[]) => comments.length === 0;
const initial = (name: string) => (name.trim()[0] ?? '?').toUpperCase();
const ago = (iso: string) => {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24
    ? `${h} h ago`
    : new Date(iso).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
};

/**
 * The comments of a stop (server/api.ts): the approved ones, and a composer. A new comment shows
 * as "Waiting for Joe" until Joe approves it in the studio. The draft stays in this tab.
 * The server renders the composer; the list loads in the browser.
 */
export default class StopComments extends Component<Signature> {
  @service declare store: Store;
  @tracked comments: Comment[] = [];
  @tracked mine: Comment[] = [];
  @tracked name = '';
  @tracked body = '';
  @tracked errors: { name?: string; body?: string; form?: string } = {};
  @tracked posting = false;
  @tracked failed = false;

  /** Runs again for each stop: the page of a stop can change to a different stop. */
  load = modifier((_section: Element, [slug]: [string]) => {
    const draft = JSON.parse(
      sessionStorage.getItem(draftKey(slug)) ?? '{}',
    ) as {
      name?: string;
      body?: string;
    };
    this.comments = [];
    this.mine = [];
    this.errors = {};
    this.failed = false;
    this.name = draft.name ?? '';
    this.body = draft.body ?? '';
    void waitForPromise(this.fetchComments(slug));
  });

  async fetchComments(slug: string) {
    const { data } = await api<{ comments: Comment[] }>(
      this.store,
      `/api/comments/${encodeURIComponent(slug)}`,
    );
    if (slug !== this.args.stop.slug) return;
    this.failed = !data?.comments;
    this.comments = data?.comments ?? [];
  }

  get all() {
    return [...this.comments, ...this.mine];
  }

  get count() {
    return `${this.body.length} / ${MAX}`;
  }

  initial = initial;
  ago = ago;

  @action input(event: Event) {
    const field = event.target as HTMLInputElement | HTMLTextAreaElement;
    if (field.name === 'name') this.name = field.value;
    if (field.name === 'body') this.body = field.value;
    if (field.name === 'name' || field.name === 'body')
      this.errors = { ...this.errors, [field.name]: undefined };
    sessionStorage.setItem(
      draftKey(this.args.stop.slug),
      JSON.stringify({ name: this.name, body: this.body }),
    );
  }

  /** ⌘↵ or Ctrl+↵ posts from the comment field. */
  @action shortcut(event: KeyboardEvent) {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey))
      (event.target as HTMLTextAreaElement).form?.requestSubmit();
  }

  @action async submit(event: SubmitEvent) {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const name = this.name.trim();
    const body = this.body.trim();
    this.errors = {
      name: name ? undefined : 'Add your name, so Joe knows who wrote it.',
      body: body ? undefined : 'Write a comment first.',
    };
    if (!name || !body) {
      (form.elements.namedItem(name ? 'body' : 'name') as HTMLElement).focus();
      return;
    }
    const website = (form.elements.namedItem('website') as HTMLInputElement)
      .value;
    this.posting = true;
    try {
      await waitForPromise(this.post(name, body, website));
    } finally {
      this.posting = false;
    }
  }

  async post(name: string, body: string, website: string) {
    const { status, data } = await api<{
      comment?: Comment;
      errors?: { name?: string; body?: string };
    }>(this.store, `/api/comments/${encodeURIComponent(this.args.stop.slug)}`, {
      name,
      body,
      website,
    });
    if (status === 429) {
      this.errors = {
        form: 'That is a lot of comments for one hour. Try again later.',
      };
      return;
    }
    if (!data?.comment) {
      this.errors = data?.errors ?? {
        form: 'The comment did not post. Try again.',
      };
      return;
    }
    this.mine = [...this.mine, { ...data.comment, state: 'pending' }];
    this.body = '';
    sessionStorage.setItem(
      draftKey(this.args.stop.slug),
      JSON.stringify({ name: this.name, body: '' }),
    );
  }

  <template>
    <section
      class="comments"
      id="comments"
      aria-labelledby="comments-h"
      {{this.load @stop.slug}}
    >
      <header class="comments-head">
        <h2 class="display" id="comments-h">Comments
          <span
            class="comments-count"
            data-testid="comments-count"
            aria-label={{countOf this.all.length "comment"}}
          >{{this.all.length}}</span></h2>
        <p class="muted">Been to {{@stop.title}}? Tell Joe what you had.</p>
      </header>
      <ol class="comment-list" aria-label="Comments" aria-live="polite">
        {{#each this.all as |c|}}
          <li class="comment {{if c.state 'is-pending'}}">
            <span class="avatar" aria-hidden="true">{{this.initial
                c.name
              }}</span>
            <div class="comment-body">
              <p class="comment-meta"><b>{{c.name}}</b>
                <time datetime={{c.createdAt}}>{{this.ago c.createdAt}}</time>
                {{#if c.state}}<span class="pending-pill"><span
                      class="pending-dot"
                      aria-hidden="true"
                    ></span>Waiting for Joe</span>{{/if}}</p>
              <p class="comment-text" data-testid="comment-text">{{c.body}}</p>
            </div>
          </li>
        {{/each}}
      </ol>
      {{#if this.failed}}
        <p class="composer-error" role="alert">The comments did not load. Reload
          the page to try again.</p>
      {{else if (isEmpty this.all)}}
        <div class="comments-empty"><Glyph
            @name="cup"
            class="comments-empty-cup"
          /><p><b>No comments yet.</b>
            Add the first one.</p></div>
      {{/if}}
      <form
        class="composer"
        novalidate
        {{on "submit" this.submit}}
        {{on "input" this.input}}
      >
        <div class="composer-row">
          <span class="avatar" aria-hidden="true">{{this.initial
              this.name
            }}</span>
          <label class="composer-field">
            <span class="composer-label">Your name</span>
            <input
              name="name"
              maxlength="80"
              autocomplete="nickname"
              spellcheck="false"
              placeholder="Sam from Montréal…"
              value={{this.name}}
              required
              aria-describedby="err-name"
              aria-invalid={{if this.errors.name "true"}}
            />
            <span
              class="composer-error"
              id="err-name"
              data-testid="err-name"
              hidden={{unless this.errors.name true}}
            >{{this.errors.name}}</span>
          </label>
        </div>
        <label class="composer-field">
          <span class="composer-label">Comment</span>
          <textarea
            name="body"
            rows="3"
            maxlength="1000"
            placeholder="The flat white was silky, and I would go back for…"
            required
            aria-describedby="err-body comment-count"
            aria-invalid={{if this.errors.body "true"}}
            value={{this.body}}
            {{on "keydown" this.shortcut}}
          ></textarea>
          <span
            class="composer-error"
            id="err-body"
            data-testid="err-body"
            hidden={{unless this.errors.body true}}
          >{{this.errors.body}}</span>
        </label>
        {{! A honeypot: people do not see it; a bot that fills it is ignored (server/api.ts). }}
        <label class="honeypot" aria-hidden="true">Website<input
            name="website"
            data-testid="honeypot"
            tabindex="-1"
            autocomplete="off"
          /></label>
        {{#if this.errors.form}}<p
            class="composer-error"
            role="alert"
          >{{this.errors.form}}</p>{{/if}}
        <div class="composer-foot">
          <p class="composer-note"><span
              class="composer-check"
              aria-hidden="true"
            >✓</span>
            Joe reads each comment before it shows.</p>
          <span
            class="composer-count mono"
            id="comment-count"
          >{{this.count}}</span>
          <button
            class="btn primary composer-send"
            type="submit"
            disabled={{this.posting}}
          >{{if this.posting "Posting…" "Post comment"}}
            <kbd aria-hidden="true">⌘↵</kbd></button>
        </div>
      </form>
    </section>
  </template>
}
