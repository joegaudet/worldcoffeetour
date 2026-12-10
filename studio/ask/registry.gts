// The Glimmer components of the WCT Marquetry catalog. They use the classes of the capture
// screen (studio.css), so a question of the Interviewer looks like the rest of the screen.
import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { fn } from '@ember/helper';
import { on } from '@ember/modifier';
import { Icon } from '@ember-joinery/ember';
import { mergeCatalogs } from '@ember-marquetry/core';
import {
  defineRegistry,
  mergeRegistries,
  type MarquetryComponentSignature,
  type Registry,
} from '@ember-marquetry/ember';
import {
  catalog as joineryCatalog,
  registry as joineryRegistry,
} from '@ember-marquetry/joinery';
import { X } from '../icons';
import type { PhotoQuestionProps } from '../interview-types';
import type { StudioPostDetail } from '../types';
import {
  askCatalog,
  type CopyDraftProps,
  type LikeChipsProps,
  type LikeDetail,
} from './catalog';

/** The Joinery catalog and the WCT catalog: what the Interviewer can show. */
export const catalog = mergeCatalogs(joineryCatalog, askCatalog);

/** A photo of the post, as a question shows it. */
export interface AskPhoto {
  src: string | null;
  /** The caption of the photo, else "Photo 2" or "Clip 3". */
  name: string;
}

/** Finds a photo of the post by its id. An id that is not on the post gives nothing. */
export type PhotoOf = (id: string) => AskPhoto | undefined;

export function photosOf(photos: StudioPostDetail['photos']): PhotoOf {
  const byId = new Map(
    photos.map((m, i) => {
      const clip = (m.media_type ?? '').startsWith('video/');
      const name = m.caption?.trim() || `${clip ? 'Clip' : 'Photo'} ${i + 1}`;
      return [m.id, { src: clip ? m.poster_url : m.url, name }] as const;
    }),
  );
  return (id) => byId.get(id);
}

interface ChipsSignature {
  Args: { options: string[]; onTap: (label: string) => void };
}

/** The chips: a tap presses a chip once. A pressed chip stays pressed. */
class Chips extends Component<ChipsSignature> {
  @tracked picked: string[] = [];

  get chips() {
    return this.args.options.map((label) => ({
      label,
      on: this.picked.includes(label),
    }));
  }

  tap = (label: string) => {
    if (this.picked.includes(label)) return;
    this.picked = [...this.picked, label];
    this.args.onTap(label);
  };

  <template>
    <div class="capture-quick" role="group" aria-label="What was true">
      {{#each this.chips as |c|}}
        <button
          type="button"
          class="capture-quick-button"
          aria-pressed={{if c.on "true" "false"}}
          {{on "click" (fn this.tap c.label)}}
        >{{c.label}}</button>
      {{/each}}
    </div>
  </template>
}

/** The chips of a question, with no photo. A tap emits `like`. */
class LikeChips extends Component<MarquetryComponentSignature<LikeChipsProps>> {
  tap = (text: string) => {
    const { photoId, kind } = this.args.props;
    void this.args.emit('like', { text, photoId, kind } satisfies LikeDetail);
  };

  <template>
    <div class="capture-ask" data-testid="ask-chips" ...attributes>
      <Chips @options={{@props.options}} @onTap={{this.tap}} />
    </div>
  </template>
}

/** A question about one photo of the post. A photo that is not on the post shows nothing. */
class PhotoQuestion extends Component<
  MarquetryComponentSignature<PhotoQuestionProps>
> {
  /** Set by `askRegistry` for each page. */
  photoOf: PhotoOf = () => undefined;

  get photo() {
    return this.photoOf(this.args.props.photoId);
  }

  tap = (text: string) => {
    const { photoId, kind } = this.args.props;
    void this.args.emit('like', { text, photoId, kind } satisfies LikeDetail);
  };

  <template>
    {{#if this.photo}}
      <div class="capture-ask" data-testid="ask-question" ...attributes>
        <h2 class="capture-title">{{@props.question}}</h2>
        <div class="capture-card capture-ask-photo" data-testid="ask-photo">
          {{#if this.photo.src}}
            <img src={{this.photo.src}} alt={{this.photo.name}} />
          {{/if}}
          <p class="capture-note">{{@props.why}}</p>
        </div>
        <Chips @options={{@props.options}} @onTap={{this.tap}} />
      </div>
    {{/if}}
  </template>
}

/** The caption and the story, with a Drop for each line that came from an answer. */
class CopyDraft extends Component<MarquetryComponentSignature<CopyDraftProps>> {
  drop = (i: number) => void this.args.emit('drop', this.args.props.marks[i]);

  get marks() {
    return this.args.props.marks.map((m, i) => ({ ...m, i }));
  }

  <template>
    <div class="capture-ask" data-testid="ask-draft" ...attributes>
      <div class="capture-card capture-script">
        <p class="capture-field">Caption</p>
        <p class="capture-note">{{@props.caption}}</p>
        <p class="capture-field">Story</p>
        <p class="capture-note">{{@props.story}}</p>
      </div>
      <ul class="capture-edits">
        {{#each this.marks as |m|}}
          <li>
            <span>{{m.text}}</span>
            <button
              type="button"
              class="text-button"
              aria-label="Drop {{m.text}}"
              {{on "click" (fn this.drop m.i)}}
            ><Icon @icon={{X}} />Drop</button>
          </li>
        {{/each}}
      </ul>
    </div>
  </template>
}

/** The registry of a page: the Joinery components, and the WCT ones with the photos of the post. */
export function askRegistry(photoOf: PhotoOf): Registry {
  class PagePhotoQuestion extends PhotoQuestion {
    photoOf = photoOf;
  }
  return mergeRegistries(
    joineryRegistry,
    defineRegistry(askCatalog, {
      PhotoQuestion: PagePhotoQuestion,
      LikeChips,
      CopyDraft,
    }),
  );
}
