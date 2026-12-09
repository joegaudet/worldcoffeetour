// Copies every Vercel Blob file that the database names into the bucket, then changes the URLs in
// the database to SITE_URL/photos/<key>. The key is the path of the Blob file, so a second run
// finds no Blob URL and changes nothing. Run it on the Railway database, after the database copy.
//   node --env-file=.env.railway.local scripts/copy-blob-to-bucket.mjs [--dry-run]
// Env: DATABASE_URL, SITE_URL, BUCKET, AWS_ENDPOINT_URL, AWS_DEFAULT_REGION, AWS_ACCESS_KEY_ID,
// AWS_SECRET_ACCESS_KEY. The Blob files are public: no Blob token. It prints no URL or secret.
import { pathToFileURL } from 'node:url';
import {
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { PHOTO_KEY } from '../server/photo-rules.ts';
import { closePools, connect } from '../server/sql.ts';

const BLOB = 'https://[a-z0-9]+\\.public\\.blob\\.vercel-storage\\.com/';

/** The Blob URLs in a column: a URL, or the Markdown of a story (JSON text). */
export const blobUrlsIn = (text) =>
  text
    ? (text.match(new RegExp(`${BLOB}[^\\s"'()<>\\[\\]\\\\]+`, 'g')) ?? [])
    : [];

/** The key of a Blob file in the bucket: its path, with the letters decoded (café, not caf%C3%A9). */
export const keyOf = (url) =>
  decodeURIComponent(new URL(url).pathname.slice(1));

/** Copies each file that is not in the bucket. A failed download stops the copy. */
export async function copyObjects(
  urls,
  { has, download, put, log, dryRun = false },
) {
  // A key that the route refuses would be a broken photo after the change of its URL.
  const refused = urls.map(keyOf).filter((key) => !PHOTO_KEY.test(key));
  if (refused.length)
    throw new Error(
      `The /photos route refuses these keys: ${refused.join(', ')}`,
    );
  const counts = { copied: 0, skipped: 0 };
  for (const url of urls) {
    const key = keyOf(url);
    if (await has(key)) {
      counts.skipped++;
      continue;
    }
    if (!dryRun) {
      const res = await download(url);
      if (!res.ok) throw new Error(`${key}: HTTP ${res.status}`);
      await put(
        key,
        new Uint8Array(await res.arrayBuffer()),
        res.headers.get('content-type') ?? 'application/octet-stream',
      );
    }
    counts.copied++;
    log(`${dryRun ? 'would copy' : 'copied'} ${key}`);
  }
  return counts;
}

/** The columns that can hold a Blob URL, and the stories (jsonb) that can link one. */
const COLUMNS = [
  ['photos', 'blob_url'],
  ['photos', 'source_url'],
  ['photos', 'poster_url'],
  ['narrations', 'blob_url'],
];

/** The HTTP client is an argument, as in scripts/cron.mjs. */
async function main(env, dryRun, http = globalThis.fetch) {
  const names = ['DATABASE_URL', 'SITE_URL', 'BUCKET', 'AWS_ENDPOINT_URL'];
  names.push('AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY');
  const missing = names.filter((name) => !env[name]);
  if (missing.length) throw new Error(`Set ${missing.join(', ')}.`);
  const base = `${env.SITE_URL.replace(/\/+$/, '')}/photos/`;
  const sql = connect(env.DATABASE_URL);
  const s3 = new S3Client({
    endpoint: env.AWS_ENDPOINT_URL,
    region: env.AWS_DEFAULT_REGION || 'auto',
    forcePathStyle: env.AWS_S3_FORCE_PATH_STYLE === 'true',
    credentials: {
      accessKeyId: env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    },
  });
  const Bucket = env.BUCKET;
  try {
    const rows = await sql.query(
      [
        ...COLUMNS.map(
          ([table, column]) => `select ${column} as t from ${table}`,
        ),
        'select story::text as t from posts',
      ].join(' union all '),
    );
    const urls = [...new Set(rows.flatMap((r) => blobUrlsIn(r.t)))];
    console.log(`${urls.length} Blob files in the database.`);
    const counts = await copyObjects(urls, {
      dryRun,
      log: (line) => console.log(line),
      has: (Key) =>
        s3.send(new HeadObjectCommand({ Bucket, Key })).then(
          () => true,
          (error) => {
            if (error?.$metadata?.httpStatusCode === 404) return false;
            throw error;
          },
        ),
      download: (url) => http(url),
      put: (Key, Body, ContentType) =>
        s3.send(new PutObjectCommand({ Bucket, Key, Body, ContentType })),
    });
    console.log(
      `${dryRun ? 'Would copy' : 'Copied'} ${counts.copied}, ${counts.skipped} already in the bucket.`,
    );
    const updates = [
      ...COLUMNS.map(
        ([table, column]) =>
          `update ${table} set ${column} = regexp_replace(${column}, '^' || $1, $2)
          where ${column} ~ ('^' || $1)`,
      ),
      `update posts set story = regexp_replace(story::text, $1, $2, 'g')::jsonb
        where story::text ~ $1`,
    ];
    if (dryRun) {
      console.log('Dry run: the database and the bucket did not change.');
      return;
    }
    // All the URLs change in one transaction, after all the files are in the bucket.
    await sql.transaction(updates.map((text) => sql.query(text, [BLOB, base])));
    console.log('Changed the Blob URLs in the database to the site.');
  } finally {
    await closePools();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
  await main(process.env, process.argv.includes('--dry-run')).catch((error) => {
    // Only the message: an error object of Postgres or S3 can hold a host or a request.
    console.error(`Failed: ${error.message}`);
    process.exitCode = 1;
  });
