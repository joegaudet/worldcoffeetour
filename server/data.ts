// The reader data: one query gives the whole tour (published stops with their photos). The
// grouping into cities, regions and trips is in app/utils/tour.ts, shared with the browser.
import { neon } from '@neondatabase/serverless';
import type { TourStop } from '../app/utils/tour';
import type { Rating } from '../app/types';

export interface Repo {
  loadTour(): Promise<TourStop[]>;
}

type Row = Record<string, unknown>;

const text = (value: unknown): string | null =>
  typeof value === 'string' ? value : null;

/** One row of the tour query as a stop. Stops with no place or location are not on the globe. */
export function toTourStop(row: Row): TourStop | null {
  const lat = Number(row['lat']);
  const lng = Number(row['lng']);
  if (
    row['lat'] == null ||
    row['lng'] == null ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng)
  )
    return null;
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
  };
}

/** The repo on Neon (HTTP driver: one request for each query, good for a serverless function). */
export function neonRepo(databaseUrl: string): Repo {
  const sql = neon(databaseUrl);
  return {
    async loadTour() {
      const rows = await sql`
        select p.slug, p.title, p.rating, to_char(p.visited_on, 'YYYY-MM-DD') as visited, p.caption,
          c.city, c.country, c.continent, c.lat, c.lng,
          (select permalink from ig_media m where m.post_id = p.id limit 1) as ig,
          coalesce((select json_agg(coalesce(ph.blob_url, ph.source_url) order by ph.position)
            from photos ph where ph.post_id = p.id), '[]') as photos
        from posts p join cafes c on c.id = p.cafe_id
        where p.status = 'published'
        order by p.visited_on desc`;
      return rows.map(toTourStop).filter((s): s is TourStop => s !== null);
    },
  };
}
