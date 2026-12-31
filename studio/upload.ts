// The browser side of an upload: the file goes straight to the store. With a bucket, the studio
// API gives a signed form (server/bucket-files.ts). With Vercel Blob, the API answers 409 and the
// Blob client gets a client token (server/blob-files.ts). It is in the studio chunk, not in the reader.
import { upload } from '@vercel/blob/client';
import { SkipCache } from '@warp-drive/core/types/request';
import type Store from '../app/services/store';
import { api, serverError } from '../app/utils/api';
import { baseType, type UploadKind } from '../server/photo-rules';
import { safeName, uploadOptions } from './upload-options';

export interface UploadedPhoto {
  url: string;
  width: number | null;
  height: number | null;
}

/** The size of the photo as the browser shows it, or null when it cannot read it. */
async function sizeOf(file: Blob) {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return { width: null, height: null };
  }
}

/** Uploads a file of a post to the store, and gives its URL. The studio API records it after. */
export async function uploadFile(
  store: Store,
  postId: string,
  file: Blob,
  name: string,
  kind: UploadKind,
): Promise<string> {
  const pathname = `posts/${postId}/${safeName(name)}`;
  const type = baseType(file.type);
  const signed = await api<{
    error?: string;
    url: string;
    fields: Record<string, string>;
    file: string;
  }>(store, `/studio/api/posts/${encodeURIComponent(postId)}/photos/upload`, {
    pathname,
    kind,
    type,
  });
  if (signed.status === 409) {
    const blob = await upload(
      pathname,
      file,
      uploadOptions(postId, file, kind),
    );
    return blob.url;
  }
  const form = signed.data;
  if (signed.status !== 200 || !form?.fields)
    throw new Error(form?.error ?? serverError(signed.status));
  const body = new FormData();
  for (const [key, value] of Object.entries(form.fields))
    body.append(key, value);
  // The file is the last field of the form: the bucket reads no field after it.
  body.append('file', new Blob([file], { type }));
  // The bucket answers 503 "SlowDown" (or 429) when some files go up at the same time: wait, then
  // try again. The signed form stays valid for 10 minutes.
  for (let attempt = 0; ; attempt++) {
    try {
      await store.requestManager.request({
        url: form.url,
        method: 'POST',
        body,
        cacheOptions: { [SkipCache]: true },
      });
      return form.file;
    } catch (error) {
      // The request manager reads each answer as JSON. The Railway bucket answers 200 with no
      // body: that is not JSON, and it is not a request error, so the file is in.
      const failed = error as { isRequestError?: boolean; status?: number };
      if (!failed.isRequestError) return form.file;
      const status = failed.status ?? 0;
      if ((status !== 503 && status !== 429) || attempt === 3)
        throw new Error(`The upload failed (${status}). Try again.`);
      await new Promise((done) => setTimeout(done, 500 * 2 ** attempt));
    }
  }
}

/** Uploads a photo of a post to the store. The studio API records it after. */
export async function uploadPhoto(
  store: Store,
  postId: string,
  file: File,
): Promise<UploadedPhoto> {
  const [size, url] = await Promise.all([
    sizeOf(file),
    uploadFile(store, postId, file, file.name, 'photo'),
  ]);
  return { url, ...size };
}

/** The size of a photo, for a file that is not a `File` (a camera photo). */
export { sizeOf };
