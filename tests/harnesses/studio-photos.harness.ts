import { find, triggerEvent } from '@ember/test-helpers';
import {
  ComponentHarness,
  createQuery,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from './host';

/** The photos of a post, in the side panel of the post page (studio/photos-panel.gts). */
export const PhotosPanelHarness = host(
  testId('photos-panel'),
  class PhotosPanelHarness extends ComponentHarness {
    #q(selector: Selector): Query {
      return createQuery(this._env, this._scope, selector);
    }

    /** The file names of the photos, in order. */
    async files(): Promise<string[]> {
      const images = this.#q(role('img'));
      const names: string[] = [];
      for (let i = 0; i < (await images.count()); i++)
        names.push(
          ((await images.nth(i).attribute('src')) ?? '').split('/').pop()!,
        );
      return names;
    }

    /** The place tag of each photo: "Cover · 1", then the numbers. */
    async places(): Promise<string[]> {
      return (await this.#q(testId('photo-place')).texts()).map((t) =>
        t.trim(),
      );
    }

    /** What the panel said last to a screen reader. */
    async said(): Promise<string> {
      return (await this.#q(testId('photo-said')).text()).trim();
    }

    async caption(n: number): Promise<string> {
      return this.#q(
        role('textbox', { name: `Caption of photo ${n}` }),
      ).inputValue();
    }

    async setCaption(n: number, text: string): Promise<void> {
      await this.#q(role('textbox', { name: `Caption of photo ${n}` })).fill(
        text,
      );
    }

    async move(n: number, way: 'earlier' | 'later'): Promise<void> {
      await this.#q(role('button', { name: `Move photo ${n} ${way}` })).click();
    }

    async canMove(n: number, way: 'earlier' | 'later'): Promise<boolean> {
      return this.#q(
        role('button', { name: `Move photo ${n} ${way}` }),
      ).isEnabled();
    }

    /** Asks to delete a photo. The panel then asks again. */
    async delete(n: number): Promise<void> {
      await this.#q(role('button', { name: `Delete photo ${n}` })).click();
    }

    async confirmDelete(): Promise<void> {
      await this.#q(role('button', { name: 'Delete for good' })).click();
    }

    async upload(files: File[]): Promise<void> {
      await this.#q(testId('photo-upload')).upload(files);
    }
  },
);
export type PhotosPanelHarness = InstanceType<typeof PhotosPanelHarness>;

/**
 * Drags the handle of photo `from` to the place of photo `to`, with pointer events. Ember only:
 * a harness query has no pointer drag.
 */
export const dragPhoto = (from: number, to: number): Promise<void> =>
  dragItem(`Drag photo ${from}`, to);

/** Drags the handle with this label to the place `to` (1 is the first) of its list. */
export async function dragItem(label: string, to: number): Promise<void> {
  const handle = find(`[aria-label="${label}"]`)!;
  const item = handle
    .closest('ol')!
    .querySelector<HTMLElement>(`[data-reorder-index="${to - 1}"]`)!;
  // elementFromPoint finds only what is in the window.
  item.scrollIntoView({ block: 'center' });
  const target = item.getBoundingClientRect();
  const at = {
    pointerId: 1,
    clientX: target.left + target.width / 2,
    clientY: target.top + target.height / 2,
  };
  await triggerEvent(handle, 'pointerdown', { pointerId: 1 });
  await triggerEvent(handle, 'pointermove', at);
  await triggerEvent(handle, 'pointerup', at);
}
