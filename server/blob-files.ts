// The photo files of the studio in Vercel Blob. The browser uploads each file straight to Blob
// with a client token (a Vercel Function takes 4.5 MB of body at most), then the studio API
// records the photo. No upload webhook: the studio sign-in would refuse it.
import { del, put } from '@vercel/blob';
import { generateClientTokenFromReadWriteToken } from '@vercel/blob/client';
import { UPLOAD_RULES, type UploadKind } from './photo-rules';

export interface PhotoFiles {
  /** The URL of the store, with no `/` at the end. The studio records only photos under it. */
  base: string;
  /** A client token for one upload of this kind to this pathname (Blob). */
  token(pathname: string, kind: UploadKind): Promise<string>;
  /**
   * A signed form upload of one file to this pathname with a new suffix, and the URL of the
   * file (the bucket, server/bucket-files.ts). Not set: the browser uses the Blob client.
   */
  upload?(
    pathname: string,
    kind: UploadKind,
    type: string,
  ): Promise<{ url: string; fields: Record<string, string>; file: string }>;
  /** A short-lived URL that reads the file of a key (the bucket is private). */
  signedUrl?(key: string, now?: Date): Promise<string>;
  /**
   * The URL that an outside service (Instagram, the transcription) reads: a fresh signed read
   * for a file of the bucket, so it does not depend on the /photos redirect. Not set: the URL.
   */
  readable?(url: string): Promise<string>;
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
    base: `https://${blobHost(token)}`,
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
  base: '',
  token: () => Promise.reject(new Error('This server has no Blob store.')),
  remove: () => Promise.resolve(),
  copy: () => Promise.reject(new Error('This server has no Blob store.')),
};

/** The URL of a file that an outside service can read (PhotoFiles.readable). */
export const readableUrl = (files: PhotoFiles | undefined, url: string) =>
  files?.readable ? files.readable(url) : Promise.resolve(url);
