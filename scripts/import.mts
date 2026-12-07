// One-time import (WI-2): the saved old site and the Instagram export into Neon, photos into Blob.
// Safe to run again: each write skips or updates a row that exists.
//   node --env-file=.env.local scripts/import.mts
import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
import { put } from '@vercel/blob';
import {
  buildStops,
  parseHomeCards,
  parseSitePost,
  type Stop,
} from './import-lib.ts';

const sql = neon(process.env.DATABASE_URL!);
const one = (rows: Record<string, unknown>[]) => {
  if (!rows[0]) throw new Error('the query gave no row');
  return rows[0] as { id: string };
};
const site = (name: string) => readFileSync(`data/site/${name}`, 'utf8');
const paths = readFileSync('data/site/paths.txt', 'utf8').trim().split('\n');
const stops = buildStops({
  ig: JSON.parse(readFileSync('data/ig-worldcoffeetour.json', 'utf8')),
  sitePosts: paths.map((p) =>
    parseSitePost(site(`${p.slice('/coffee/'.length, -1)}.html`), p),
  ),
  cards: parseHomeCards(site('index.html')),
});

async function upsertStop(stop: Stop): Promise<string> {
  const { cafe } = stop;
  const { id: cafeId } = one(
    await sql`
    insert into cafes (name, city, country, continent, lat, lng)
    values (${cafe.name}, ${cafe.city}, ${cafe.country}, ${cafe.continent}, ${cafe.lat}, ${cafe.lng})
    on conflict (name, city) do update set
      country = coalesce(cafes.country, excluded.country),
      continent = coalesce(cafes.continent, excluded.continent),
      lat = coalesce(cafes.lat, excluded.lat),
      lng = coalesce(cafes.lng, excluded.lng)
    returning id`,
  );
  const inserted = await sql`
    insert into posts (slug, visited_on, rating, status, title, caption, cafe_id, published_at)
    values (${stop.slug}, ${stop.visitedOn}, ${stop.rating}, ${stop.status}, ${stop.title}, ${stop.caption},
            ${cafeId}, ${stop.status === 'published' ? stop.visitedOn : null})
    on conflict (slug) do nothing
    returning id`;
  const { id } = one(
    inserted.length
      ? inserted
      : await sql`select id from posts where slug = ${stop.slug}`,
  );
  if (stop.igMediaId)
    await sql`
      insert into ig_media (ig_media_id, permalink, caption, taken_at, post_id)
      values (${stop.igMediaId}, ${stop.igPermalink}, ${stop.igCaption}, ${stop.visitedOn}, ${id})
      on conflict (ig_media_id) do nothing`;
  return id;
}

async function copyPhotos(stop: Stop, postId: string) {
  const done = new Set(
    (
      await sql`select position from photos where post_id = ${postId} and blob_url is not null`
    ).map((r) => r.position),
  );
  for (const [position, url] of stop.photos.entries()) {
    if (done.has(position)) continue;
    const res = await fetch(url);
    if (!res.ok) {
      console.warn(
        `photo ${stop.slug} #${position}: HTTP ${res.status}, kept the source URL only`,
      );
      await sql`insert into photos (post_id, position, source_url) values (${postId}, ${position}, ${url})
                on conflict (post_id, position) do nothing`;
      continue;
    }
    const type = res.headers.get('content-type') ?? 'image/jpeg';
    const ext = type.includes('mp4')
      ? 'mp4'
      : type.includes('png')
        ? 'png'
        : 'jpg';
    const blob = await put(
      `photos/${stop.slug}/${position}.${ext}`,
      Buffer.from(await res.arrayBuffer()),
      {
        access: 'public',
        allowOverwrite: true,
        contentType: type,
      },
    );
    await sql`insert into photos (post_id, position, blob_url, source_url) values (${postId}, ${position}, ${blob.url}, ${url})
              on conflict (post_id, position) do update set blob_url = excluded.blob_url`;
  }
}

let n = 0;
for (const stop of stops) {
  const id = await upsertStop(stop);
  await copyPhotos(stop, id);
  if (++n % 20 === 0) console.log(`${n}/${stops.length}`);
}
const [counts] = await sql`
  select count(*)::int as posts,
         count(*) filter (where status = 'published')::int as published,
         (select count(*)::int from photos where blob_url is not null) as photos,
         (select count(*)::int from photos where blob_url is null) as missing_photos
  from posts`;
console.log(counts);
