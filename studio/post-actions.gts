import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { fn, hash } from '@ember/helper';
import { on } from '@ember/modifier';
import { LinkTo } from '@ember/routing';
import { Button, Icon } from '@ember-joinery/ember';
import { Archive, ExternalLink, Pencil, Trash2, X } from './icons';
import type { StudioPost } from './types';

type Answer = { ok: true } | { ok: false; message: string };

interface Signature {
  Args: {
    post: StudioPost;
    /** Archives the post. Without it, no Archive. */
    onArchive?: (id: string) => Promise<Answer>;
    /** Deletes the post. Without it, no Delete. The server refuses a published post. */
    onDelete?: (id: string) => Promise<Answer>;
    /** The reason when the server refuses. */
    onError: (message: string) => void;
  };
}

/**
 * The icon buttons of one post in the list: Edit, View on the site (published), Archive, and
 * Delete (not published). Delete asks first: the trash becomes "Delete" and a cancel cross.
 */
export default class PostActions extends Component<Signature> {
  @tracked confirming = false;

  get published() {
    return this.args.post.status === 'published';
  }

  get canArchive() {
    return Boolean(this.args.onArchive) && this.args.post.status !== 'archived';
  }

  get canDelete() {
    return Boolean(this.args.onDelete) && !this.published;
  }

  get siteUrl() {
    return `/coffee/${encodeURIComponent(this.args.post.slug)}`;
  }

  run = async (action: ((id: string) => Promise<Answer>) | undefined) => {
    this.confirming = false;
    const answer = await action?.(this.args.post.id);
    if (answer && !answer.ok) this.args.onError(answer.message);
  };

  ask = () => (this.confirming = true);
  cancel = () => (this.confirming = false);

  <template>
    <span class="studio-row-actions">
      {{#if this.confirming}}
        <Button
          @variant="destructive"
          @size="sm"
          aria-label="Delete {{@post.title}} for good"
          {{on "click" (fn this.run @onDelete)}}
        ><Icon @icon={{Trash2}} />Delete</Button>
        <Button
          @variant="ghost"
          @size="icon"
          aria-label="Cancel"
          {{on "click" this.cancel}}
        ><Icon @icon={{X}} /></Button>
      {{else}}
        <LinkTo
          @route="studio.post"
          @model={{@post.id}}
          @query={{hash edit="form"}}
          class="studio-row-action"
          aria-label="Edit {{@post.title}}"
          title="Edit"
          data-label="Edit"
          data-testid="studio-row-action"
        ><Icon @icon={{Pencil}} /></LinkTo>
        {{#if this.published}}
          <a
            href={{this.siteUrl}}
            target="_blank"
            rel="noopener noreferrer"
            class="studio-row-action"
            aria-label="View {{@post.title}} on the site"
            title="View on the site"
            data-label="View"
            data-testid="studio-row-action"
          ><Icon @icon={{ExternalLink}} /></a>
        {{/if}}
        {{#if this.canArchive}}
          <button
            type="button"
            class="studio-row-action is-archive"
            aria-label="Archive {{@post.title}}"
            title="Archive"
            data-label="Archive"
            data-testid="studio-row-action"
            {{on "click" (fn this.run @onArchive)}}
          ><Icon @icon={{Archive}} /></button>
        {{/if}}
        {{#if this.canDelete}}
          <button
            type="button"
            class="studio-row-action is-danger"
            aria-label="Delete {{@post.title}}"
            title="Delete"
            data-label="Delete"
            data-testid="studio-row-action"
            {{on "click" this.ask}}
          ><Icon @icon={{Trash2}} /></button>
        {{/if}}
      {{/if}}
    </span>
  </template>
}
