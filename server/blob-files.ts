// The photo files of the studio in Vercel Blob. The browser uploads each file straight to Blob
// with a client token (a Vercel Function takes 4.5 MB of body at most), then the studio API
// records the photo. No upload webhook: the studio sign-in would refuse it.
import { del } from '@vercel/blob';
import { generateClientTokenFromReadWriteToken } from '@vercel/blob/client';
import { PHOTO_MAX_BYTES, PHOTO_TYPES } from './photo-rules';

export interface PhotoFiles {
  /** The host of the Blob store. The studio records only photos on it. */
  host: string;
  /** A client token for one upload to this pathname. */
  token(pathname: string): Promise<string>;
  remove(url: string): Promise<void>;
}

/** The public host of the store of a read-write token: vercel_blob_rw_<store>_<secret>. */
export const blobHost = (token: string) =>
  `${(token.split('_')[3] ?? '').toLowerCase()}.public.blob.vercel-storage.com`;

export function blobFiles(token: string): PhotoFiles {
  return {
    host: blobHost(token),
    token: (pathname) =>
      generateClientTokenFromReadWriteToken({
        token,
        pathname,
        allowedContentTypes: PHOTO_TYPES,
        maximumSizeInBytes: PHOTO_MAX_BYTES,
        addRandomSuffix: true,
        validUntil: Date.now() + 10 * 60 * 1000,
      }),
    remove: (url) => del(url, { token }),
  };
}

/** No Blob store (the tests and local runs): an upload is refused. */
export const noFiles: PhotoFiles = {
  host: '',
  token: () => Promise.reject(new Error('This server has no Blob store.')),
  remove: () => Promise.resolve(),
};
