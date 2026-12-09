// The reader data: one query gives the whole tour (published stops with their photos). The
// grouping into cities, regions and trips is in app/utils/tour.ts, shared with the browser.
import { neon } from '@neondatabase/serverless';
import { micromark } from 'micromark';
import type { TourStop } from '../app/utils/tour';
import type { Rating } from '../app/types';

export interface Repo {
  loadTour(): Promise<TourStop[]>;
}

type Row = Record<string, unknown>;

const text = (value: unknown): string | null =>
  typeof value === 'string' ? value : null;

/**
 * One row of the tour query as a stop. A stop with no location, city, country or continent is
 * not on the globe: the links of its city and region need them.
 */
export function toTourStop(row: Row): TourStop | null {
  const lat = Number(row['lat']);
  const lng = Number(row['lng']);
  if (
    row['lat'] == null ||
    row['lng'] == null ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    !text(row['city']) ||
    !text(row['country']) ||
    !text(row['continent'])
  )
    return null;
  const story = text(row['story']);
  return {
    slug: String(row['slug']),
    title: String(row['title']),
    rating: text(row['rating']) as Rating | null,
    visited: String(row['visited']),
    caption: text(row['caption']) ?? '',
    city: text(row['city']) ?? '',
    country: text(row['country']) ?? '',
    continent: text(row['continent']) ?? '',
    lat,
    lng,
    ig: text(row['ig']),
    photos: Array.isArray(row['photos'])
      ? row['photos'].filter((p): p is string => typeof p === 'string')
      : [],
    videos: Array.isArray(row['videos'])
      ? (row['videos'] as { src?: unknown; poster?: unknown }[])
          .filter((v) => typeof v.src === 'string')
          .map((v) => ({ src: v.src as string, poster: text(v.poster) }))
      : [],
    // micromark escapes raw HTML and drops unsafe link protocols by default: the review skill
    // can write a story too, so the reader never gets its HTML as it is.
    storyHtml: story ? micromark(story) : null,
  };
}

/** The repo on Neon (HTTP driver: one request for each query, good for a serverless function). */
export function neonRepo(databaseUrl: string): Repo {
  const sql = neon(databaseUrl);
  return {
    async loadTour() {
      const rows = await sql`
        select p.slug, p.title, p.rating, to_char(p.visited_on, 'YYYY-MM-DD') as visited, p.caption,
          p.story #>> '{}' as story, c.city, c.country, c.continent, c.lat, c.lng,
          (select permalink from ig_media m where m.post_id = p.id limit 1) as ig,
          coalesce((select json_agg(coalesce(ph.blob_url, ph.source_url) order by ph.position)
            from photos ph where ph.post_id = p.id
              and (ph.media_type is null or ph.media_type not like 'video/%')), '[]') as photos,
          coalesce((select json_agg(json_build_object('src', ph.blob_url, 'poster', ph.poster_url)
              order by ph.position)
            from photos ph where ph.post_id = p.id and ph.media_type like 'video/%'), '[]')
            as videos
        from posts p join cafes c on c.id = p.cafe_id
        where p.status = 'published'
        order by p.visited_on desc`;
      return rows.map(toTourStop).filter((s): s is TourStop => s !== null);
    },
  };
}
