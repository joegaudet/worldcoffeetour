// The photo files of the studio in Vercel Blob. The browser uploads each file straight to Blob
// with a client token (a Vercel Function takes 4.5 MB of body at most), then the studio API
// records the photo. No upload webhook: the studio sign-in would refuse it.
import { del, put } from '@vercel/blob';
import { generateClientTokenFromReadWriteToken } from '@vercel/blob/client';
import { UPLOAD_RULES, type UploadKind } from './photo-rules';

export interface PhotoFiles {
  /** The host of the Blob store. The studio records only photos on it. */
  host: string;
  /** A client token for one upload of this kind to this pathname. */
  token(pathname: string, kind: UploadKind): Promise<string>;
  remove(url: string): Promise<void>;
  /** Copies a photo from another site (Instagram) into the store, and gives its URL. */
  copy(source: string, pathname: string): Promise<string>;
}

/** The public host of the store of a read-write token: vercel_blob_rw_<store>_<secret>. */
export const blobHost = (token: string) =>
  `${(token.split('_')[3] ?? '').toLowerCase()}.public.blob.vercel-storage.com`;

/** The HTTP client of the copy is an argument: the tests give a stub. */
export function blobFiles(
  token: string,
  http: (url: string) => Promise<Response> = globalThis.fetch,
): PhotoFiles {
  return {
    host: blobHost(token),
    token: (pathname, kind) =>
      generateClientTokenFromReadWriteToken({
        token,
        pathname,
        allowedContentTypes: UPLOAD_RULES[kind].types,
        maximumSizeInBytes: UPLOAD_RULES[kind].max,
        addRandomSuffix: true,
        validUntil: Date.now() + 10 * 60 * 1000,
      }),
    remove: (url) => del(url, { token }),
    async copy(source, pathname) {
      const res = await http(source);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await put(pathname, await res.arrayBuffer(), {
        access: 'public',
        token,
        addRandomSuffix: true,
        contentType: res.headers.get('content-type') ?? 'image/jpeg',
      });
      return blob.url;
    },
  };
}

/** No Blob store (the tests and local runs): an upload is refused. */
export const noFiles: PhotoFiles = {
  host: '',
  token: () => Promise.reject(new Error('This server has no Blob store.')),
  remove: () => Promise.resolve(),
  copy: () => Promise.reject(new Error('This server has no Blob store.')),
};
