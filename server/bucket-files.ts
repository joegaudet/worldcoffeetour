// The photo files of the studio in an S3 bucket (a Railway bucket). The bucket is private:
// - The browser uploads each file straight to the bucket with a signed form (a POST policy).
//   The policy sets the key, the type and the size limit, as the Blob client token did.
// - The URL of a file is on the site: SITE_URL/photos/<key>. The route of app.ts redirects it
//   to a signed read URL, so the file comes from the bucket, with no egress of the server.
import { randomBytes } from 'node:crypto';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { PhotoFiles } from './blob-files';
import { UPLOAD_RULES } from './photo-rules';

export interface BucketEnv {
  /** The origin of the site, for example https://worldcoffeetour.com. */
  SITE_URL?: string;
  BUCKET?: string;
  AWS_ENDPOINT_URL?: string;
  AWS_DEFAULT_REGION?: string;
  AWS_ACCESS_KEY_ID?: string;
  AWS_SECRET_ACCESS_KEY?: string;
  /** `true` for path-style URLs (endpoint/bucket/key), which some older buckets need. */
  AWS_S3_FORCE_PATH_STYLE?: string;
}

const BUCKET_NAMES = [
  'BUCKET',
  'AWS_ENDPOINT_URL',
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
] as const;

/**
 * True when the server has all the settings of a bucket: then it uses the bucket, not Blob.
 * False when it has none. With only some, it throws with the names that are missing (never a
 * value), so the server does not start and quietly put the photos in Blob.
 */
export function hasBucket(env: BucketEnv): boolean {
  if (!BUCKET_NAMES.some((name) => env[name])) return false;
  const missing = [...BUCKET_NAMES, 'SITE_URL' as const].filter(
    (name) => !env[name],
  );
  if (missing.length)
    throw new Error(
      `The bucket settings are not complete. Set ${missing.join(', ')}.`,
    );
  return true;
}

/** A signed read is good for 2 hours from the start of its hour, and the redirect for 1 hour. */
export const READ_SECONDS = 2 * 60 * 60;
const HOUR = 60 * 60 * 1000;

/** `posts/p/cup.jpg` → `posts/p/cup-<12 hex>.jpg`: each upload gets a new key, as with Blob. */
const suffixed = (pathname: string) =>
  pathname.replace(
    /(\.[\w-]+)?$/,
    (ext) => `-${randomBytes(6).toString('hex')}${ext}`,
  );

export function bucketFiles(
  env: BucketEnv,
  http: (url: string) => Promise<Response> = globalThis.fetch,
): PhotoFiles & { client: S3Client } {
  const Bucket = env.BUCKET ?? '';
  const base = `${(env.SITE_URL ?? '').replace(/\/+$/, '')}/photos`;
  const client = new S3Client({
    endpoint: env.AWS_ENDPOINT_URL ?? '',
    region: env.AWS_DEFAULT_REGION || 'auto',
    forcePathStyle: env.AWS_S3_FORCE_PATH_STYLE === 'true',
    credentials: {
      accessKeyId: env.AWS_ACCESS_KEY_ID ?? '',
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY ?? '',
    },
  });
  const fileOf = (key: string) => `${base}/${key}`;
  return {
    client,
    base,
    token: () =>
      Promise.reject(new Error('The bucket takes signed form uploads.')),
    async upload(pathname, kind, type) {
      const Key = suffixed(pathname);
      const { url, fields } = await createPresignedPost(client, {
        Bucket,
        Key,
        Fields: { 'Content-Type': type },
        Conditions: [
          ['content-length-range', 1, UPLOAD_RULES[kind].max],
          ['eq', '$Content-Type', type],
        ],
        Expires: 10 * 60,
      });
      return { url, fields, file: fileOf(Key) };
    },
    signedUrl: (key, now = new Date()) =>
      getSignedUrl(client, new GetObjectCommand({ Bucket, Key: key }), {
        expiresIn: READ_SECONDS,
        // The same URL for the whole hour, so the browser can keep the file in its cache.
        signingDate: new Date(Math.floor(now.getTime() / HOUR) * HOUR),
      }),
    // A fresh signature (not the one of the hour): Instagram can read it for the whole hour.
    readable: (url) =>
      url.startsWith(`${base}/`)
        ? getSignedUrl(
            client,
            new GetObjectCommand({
              Bucket,
              Key: decodeURIComponent(url.slice(base.length + 1)),
            }),
            { expiresIn: 60 * 60 },
          )
        : Promise.resolve(url),
    async remove(url) {
      if (!url.startsWith(`${base}/`)) return;
      await client.send(
        new DeleteObjectCommand({ Bucket, Key: url.slice(base.length + 1) }),
      );
    },
    async copy(source, pathname) {
      const res = await http(source);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const Key = suffixed(pathname);
      await client.send(
        new PutObjectCommand({
          Bucket,
          Key,
          Body: new Uint8Array(await res.arrayBuffer()),
          ContentType: res.headers.get('content-type') ?? 'image/jpeg',
        }),
      );
      return fileOf(Key);
    },
  };
}
