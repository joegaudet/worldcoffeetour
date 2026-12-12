import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render, settled } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import PhotosPanel, { photoProblem } from '../../../studio/photos-panel';
import type { PhotoDetail } from '../../../server/posts-store';
import {
  PhotosPanelHarness,
  dragPhoto,
} from 'worldcoffeetour/tests/harnesses/studio-photos.harness';

const photo = (id: string, caption: string | null = null): PhotoDetail => ({
  id,
  url: `https://store.public.blob.vercel-storage.com/posts/p/${id}.jpg`,
  caption,
  width: 1080,
  height: 1350,
  media_type: 'image/jpeg',
  poster_url: null,
});
const three = [photo('a', 'The bar'), photo('b'), photo('c')];

module('Integration | Studio | photos panel', function (hooks) {
  setupRenderingTest(hooks);

  test('it shows the photos in order, and moves one earlier or later', async function (assert) {
    const orders: string[][] = [];
    const order = (ids: string[]) => {
      orders.push(ids);
      return Promise.resolve();
    };
    const none = () => Promise.resolve();
    await render(
      <template>
        <PhotosPanel
          @photos={{three}}
          @onOrder={{order}}
          @onCaption={{none}}
          @onRemove={{none}}
          @onUpload={{none}}
        />
      </template>,
    );
    const panel = new PhotosPanelHarness(ember());
    await panel.files.should.deep.equal(['a.jpg', 'b.jpg', 'c.jpg']);
    assert.strictEqual(await panel.caption(1), 'The bar');
    assert.false(await panel.canMove(1, 'earlier'));
    assert.false(await panel.canMove(3, 'later'));
    await panel.move(2, 'earlier');
    await panel.move(2, 'later');
    assert.deepEqual(orders, [
      ['b', 'a', 'c'],
      ['a', 'c', 'b'],
    ]);
  });

  test('a drag of the handle moves a photo; the first photo is the cover, and the move is said', async function (assert) {
    const orders: string[][] = [];
    const order = (ids: string[]) => {
      orders.push(ids);
      return Promise.resolve();
    };
    const none = () => Promise.resolve();
    await render(
      <template>
        <PhotosPanel
          @photos={{three}}
          @onOrder={{order}}
          @onCaption={{none}}
          @onRemove={{none}}
          @onUpload={{none}}
        />
      </template>,
    );
    const panel = new PhotosPanelHarness(ember());
    await panel.places.should.deep.equal(['Cover · 1', '2', '3']);
    await dragPhoto(3, 1);
    assert.deepEqual(orders, [['c', 'a', 'b']]);
    await panel.said.should.equal('Photo 3 moved to 1.');
    await dragPhoto(2, 2);
    assert.strictEqual(orders.length, 1, 'a drop at the same place is no move');
  });

  test('it saves a caption, and deletes a photo only after a second click', async function (assert) {
    const captions: [string, string][] = [];
    const removed: string[] = [];
    const caption = (id: string, text: string) => {
      captions.push([id, text]);
      return Promise.resolve();
    };
    const remove = (id: string) => {
      removed.push(id);
      return Promise.resolve();
    };
    const none = () => Promise.resolve();
    await render(
      <template>
        <PhotosPanel
          @photos={{three}}
          @onOrder={{none}}
          @onCaption={{caption}}
          @onRemove={{remove}}
          @onUpload={{none}}
        />
      </template>,
    );
    const panel = new PhotosPanelHarness(ember());
    await panel.setCaption(2, 'Latte art');
    assert.deepEqual(captions, [['b', 'Latte art']]);
    await panel.delete(3);
    assert.deepEqual(removed, []);
    await panel.confirmDelete();
    assert.deepEqual(removed, ['c']);
  });

  test('it gives the chosen files to the upload', async function (assert) {
    const uploads: string[][] = [];
    const upload = (files: File[]) => {
      uploads.push(files.map((f) => f.name));
      return Promise.resolve();
    };
    const none = () => Promise.resolve();
    await render(
      <template>
        <PhotosPanel
          @photos={{three}}
          @onOrder={{none}}
          @onCaption={{none}}
          @onRemove={{none}}
          @onUpload={{upload}}
        />
      </template>,
    );
    const panel = new PhotosPanelHarness(ember());
    await panel.upload([
      new File(['x'], 'cup.jpg', { type: 'image/jpeg' }),
      new File(['y'], 'bar.png', { type: 'image/png' }),
    ]);
    await settled();
    assert.deepEqual(uploads, [['cup.jpg', 'bar.png']]);
  });

  test('photoProblem refuses a file that is not a photo, or that is too large', function (assert) {
    const file = (type: string, bytes = 10) =>
      new File([new Uint8Array(bytes)], 'f', { type });
    assert.strictEqual(photoProblem(file('image/jpeg')), null);
    assert.strictEqual(
      photoProblem(file('image/heic')),
      'f: give a JPEG, PNG, WebP or AVIF photo.',
    );
    assert.strictEqual(
      photoProblem(file('image/png', 20 * 1024 * 1024 + 1)),
      'f: a photo can be 20 MB at most.',
    );
  });
});
