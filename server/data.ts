// The reader data: the queries on Neon, and the pure functions that shape their rows for the pages.
import { neon } from '@neondatabase/serverless';

export type Rating = '1' | '2' | '3' | '4' | '5' | '5+';

export interface StopCard {
  slug: string;
  title: string;
  rating: Rating | null;
  visitedOn: string;
  city: string | null;
  country: string | null;
  continent: string | null;
  photo: string | null;
  lat: number | null;
  lng: number | null;
}

/** One pin of the map, with the fields of its popup. */
export interface Pin {
  slug: string;
  title: string;
  place: string;
  rating: Rating | null;
  lat: number;
  lng: number;
}

export interface StopPage extends StopCard {
  caption: string;
  photos: string[];
  neighbourhood: string | null;
  instagram: string | null;
  website: string | null;
  igPermalink: string | null;
  story: string[];
}

export interface CityGroup {
  city: string;
  country: string | null;
  continent: string | null;
  count: number;
  stops: StopCard[];
}

export interface Repo {
  listStops(): Promise<StopCard[]>;
  getStop(slug: string): Promise<StopPage | null>;
}

const newestFirst = (a: StopCard, b: StopCard) =>
  b.visitedOn.localeCompare(a.visitedOn);

/** Groups the stops by city: the city with the latest stop first, and the stops of a city newest first. */
export function groupByCity(stops: StopCard[]): CityGroup[] {
  const groups = new Map<string, CityGroup>();
  for (const stop of [...stops].sort(newestFirst)) {
    const city = stop.city ?? 'Somewhere';
    const key = `${city}|${stop.country ?? ''}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        city,
        country: stop.country,
        continent: stop.continent,
        count: 0,
        stops: [],
      };
      groups.set(key, group);
    }
    group.stops.push(stop);
    group.count++;
  }
  return [...groups.values()];
}

/** The pins of the stops that have a location. */
export function toPins(stops: StopCard[]): Pin[] {
  return stops.flatMap(({ slug, title, rating, city, country, lat, lng }) =>
    lat == null || lng == null
      ? []
      : [
          {
            slug,
            title,
            place: [city, country].filter(Boolean).join(', '),
            rating,
            lat,
            lng,
          },
        ],
  );
}

const day = (value: unknown) =>
  value instanceof Date
    ? value.toISOString().slice(0, 10)
    : String(value).slice(0, 10);

type Row = Record<string, unknown>;
const str = (row: Row, key: string): string | null => {
  const value = row[key];
  if (typeof value === 'string') return value;
  return typeof value === 'number' ? String(value) : null;
};

const num = (row: Row, key: string): number | null =>
  row[key] == null ? null : Number(row[key]);

function toCard(row: Row): StopCard {
  return {
    slug: String(row['slug']),
    title: String(row['title']),
    rating: str(row, 'rating') as Rating | null,
    visitedOn: day(row['visited_on']),
    city: str(row, 'city'),
    country: str(row, 'country'),
    continent: str(row, 'continent'),
    photo: str(row, 'photo'),
    lat: num(row, 'lat'),
    lng: num(row, 'lng'),
  };
}

/** The story is a list of paragraphs (jsonb). Anything else gives no story. */
function toStory(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((p): p is string => typeof p === 'string')
    : [];
}

/** The repo on Neon (HTTP driver: one request for each query, good for a serverless function). */
export function neonRepo(databaseUrl: string): Repo {
  const sql = neon(databaseUrl);
  return {
    async listStops() {
      const rows = await sql`
        select p.slug, p.title, p.rating, p.visited_on, c.city, c.country, c.continent, c.lat, c.lng,
          (select coalesce(ph.blob_url, ph.source_url) from photos ph
            where ph.post_id = p.id order by ph.position limit 1) as photo
        from posts p left join cafes c on c.id = p.cafe_id
        where p.status = 'published'
        order by p.visited_on desc`;
      return rows.map(toCard);
    },
    async getStop(slug) {
      const rows = await sql`
        select p.slug, p.title, p.rating, p.visited_on, p.caption, p.story,
          c.city, c.country, c.continent, c.lat, c.lng, c.neighbourhood, c.instagram, c.website,
          (select permalink from ig_media m where m.post_id = p.id limit 1) as ig_permalink,
          coalesce((select json_agg(coalesce(ph.blob_url, ph.source_url) order by ph.position)
            from photos ph where ph.post_id = p.id), '[]') as photos
        from posts p left join cafes c on c.id = p.cafe_id
        where p.slug = ${slug} and p.status = 'published'`;
      const row = rows[0];
      if (!row) return null;
      const photos = (row['photos'] as string[] | null) ?? [];
      return {
        ...toCard({ ...row, photo: photos[0] ?? null }),
        caption: String(row['caption'] ?? ''),
        photos,
        neighbourhood: str(row, 'neighbourhood'),
        instagram: str(row, 'instagram'),
        website: str(row, 'website'),
        igPermalink: str(row, 'ig_permalink'),
        story: toStory(row['story']),
      };
    },
  };
}
