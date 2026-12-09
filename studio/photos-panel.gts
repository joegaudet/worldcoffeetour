import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { fn } from '@ember/helper';
import { on } from '@ember/modifier';
import { Button, Icon } from '@ember-joinery/ember';
import type { PhotoDetail } from '../server/posts-store';
import { PHOTO_MAX_BYTES, PHOTO_TYPES } from '../server/photo-rules';
import { ArrowLeft, ArrowRight, Trash2, X } from './icons';

interface Signature {
  Args: {
    photos: PhotoDetail[];
    /** The ids of all the photos, in the new order. */
    onOrder: (ids: string[]) => Promise<void>;
    onCaption: (id: string, caption: string) => Promise<void>;
    onRemove: (id: string) => Promise<void>;
    onUpload: (files: File[]) => Promise<void>;
  };
}

/** Why the studio refuses this file, or null. */
export function photoProblem(file: File): string | null {
  if (!PHOTO_TYPES.includes(file.type))
    return `${file.name}: give a JPEG, PNG, WebP or AVIF photo.`;
  if (file.size > PHOTO_MAX_BYTES)
    return `${file.name}: a photo can be ${PHOTO_MAX_BYTES / 1024 / 1024} MB at most.`;
  return null;
}

const ACCEPT = PHOTO_TYPES.join(',');
const numberOf = (i: number) => i + 1;
/** The caption, or the place of the photo: a photo with no alt text is not in the list for a screen reader. */
const altOf = (photo: PhotoDetail, i: number) =>
  photo.caption ?? `Photo ${i + 1}`;

/** The photos of a post, in the side panel of the post page: order, captions, delete, upload. */
export default class PhotosPanel extends Component<Signature> {
  /** The photo that waits for the second click of its delete. */
  @tracked deleting: string | null = null;

  isFirst = (i: number) => i === 0;
  isLast = (i: number) => i === this.args.photos.length - 1;
  isDeleting = (id: string) => this.deleting === id;

  move = (i: number, by: number) => {
    const ids = this.args.photos.map((p) => p.id);
    const [moved] = ids.splice(i, 1);
    ids.splice(i + by, 0, moved!);
    return this.args.onOrder(ids);
  };

  caption = (photo: PhotoDetail, event: Event) =>
    this.args.onCaption(photo.id, (event.target as HTMLInputElement).value);

  askDelete = (id: string) => {
    this.deleting = id;
  };

  keep = () => {
    this.deleting = null;
  };

  remove = async (id: string) => {
    this.deleting = null;
    await this.args.onRemove(id);
  };

  upload = async (event: Event) => {
    const input = event.target as HTMLInputElement;
    const files = [...(input.files ?? [])];
    input.value = '';
    if (files.length) await this.args.onUpload(files);
  };

  <template>
    <section class="photos-panel" data-testid="photos-panel">
      <h2>Photos</h2>
      <ol class="studio-photo-list">
        {{#each @photos key="id" as |photo i|}}
          <li class="studio-photo">
            <img src={{photo.url}} alt={{altOf photo i}} loading="lazy" />
            <input
              type="text"
              aria-label="Caption of photo {{numberOf i}}"
              placeholder="Caption"
              value={{photo.caption}}
              {{on "change" (fn this.caption photo)}}
            />
            <div class="studio-photo-tools">
              <button
                type="button"
                class="studio-photo-tool"
                aria-label="Move photo {{numberOf i}} earlier"
                disabled={{this.isFirst i}}
                {{on "click" (fn this.move i -1)}}
              ><Icon @icon={{ArrowLeft}} /></button>
              <button
                type="button"
                class="studio-photo-tool"
                aria-label="Move photo {{numberOf i}} later"
                disabled={{this.isLast i}}
                {{on "click" (fn this.move i 1)}}
              ><Icon @icon={{ArrowRight}} /></button>
              {{#if (this.isDeleting photo.id)}}
                <Button
                  @variant="destructive"
                  type="button"
                  {{on "click" (fn this.remove photo.id)}}
                ><Icon @icon={{Trash2}} />Delete for good</Button>
                <Button
                  @variant="ghost"
                  type="button"
                  {{on "click" this.keep}}
                ><Icon @icon={{X}} />Keep</Button>
              {{else}}
                <button
                  type="button"
                  class="studio-photo-tool"
                  aria-label="Delete photo {{numberOf i}}"
                  {{on "click" (fn this.askDelete photo.id)}}
                ><Icon @icon={{Trash2}} />Delete</button>
              {{/if}}
            </div>
          </li>
        {{else}}
          <li class="muted">No photos.</li>
        {{/each}}
      </ol>
      <label class="studio-upload">
        <span>Add photos</span>
        <input
          type="file"
          accept={{ACCEPT}}
          multiple
          data-testid="photo-upload"
          {{on "change" this.upload}}
        />
      </label>
    </section>
  </template>
}
