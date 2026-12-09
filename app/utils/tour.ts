// The tour: the stops, grouped into cities, regions (continents) and trips. Pure functions; the
// server (props, status codes) and the browser (routes, search) use the same grouping.
import type { Rating } from 'worldcoffeetour/types';

export interface TourStop {
  slug: string;
  title: string;
  rating: Rating | null;
  /** The visit date, YYYY-MM-DD. */
  visited: string;
  caption: string;
  city: string;
  country: string;
  continent: string;
  lat: number;
  lng: number;
  /** The Instagram permalink. */
  ig: string | null;
  photos: string[];
  /** The clips of a studio capture, after the photos. */
  videos?: { src: string; poster: string | null }[];
  /** The long story as HTML (server/data.ts makes it from the Markdown), or null. */
  storyHtml: string | null;
}

export interface Stop extends TourStop {
  cityId: string;
  regionId: string;
  tripId: string;
}

export interface City {
  id: string;
  city: string;
  country: string;
  continent: string;
  regionId: string;
  stops: Stop[];
}

export interface Region {
  id: string;
  name: string;
  cities: City[];
  stops: Stop[];
}

export interface Trip {
  id: string;
  name: string;
  /** Month and year of the first stop, for example "Jan 2024". */
  when: string;
  places: string[];
  /** The stops in visit order. */
  stops: Stop[];
}

export interface Tour {
  stops: Stop[];
  bySlug: Map<string, Stop>;
  cities: City[];
  regions: Region[];
  trips: Trip[];
  /** All stops, oldest first. */
  timeline: Stop[];
}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const TRIP_GAP_DAYS = 12;

export const slugify = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const monthYear = (iso: string) =>
  `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

const days = (a: string, b: string) =>
  Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
const newestFirst = (a: TourStop, b: TourStop) =>
  b.visited.localeCompare(a.visited);
const oldestFirst = (a: TourStop, b: TourStop) =>
  a.visited.localeCompare(b.visited);

export function buildTour(input: TourStop[]): Tour {
  const stops: Stop[] = [...input].sort(newestFirst).map((s) => ({
    ...s,
    cityId: slugify(`${s.city}-${s.country}`),
    regionId: slugify(s.continent),
    tripId: '',
  }));
  const cities = groupCities(stops);
  const regions = groupRegions(cities);
  const trips = groupTrips(stops);
  return {
    stops,
    bySlug: new Map(stops.map((s) => [s.slug, s])),
    cities,
    regions,
    trips,
    timeline: [...stops].sort(oldestFirst),
  };
}

function groupCities(stops: Stop[]): City[] {
  const cities = new Map<string, City>();
  for (const s of stops) {
    let city = cities.get(s.cityId);
    if (!city) {
      city = {
        id: s.cityId,
        city: s.city,
        country: s.country,
        continent: s.continent,
        regionId: s.regionId,
        stops: [],
      };
      cities.set(s.cityId, city);
    }
    city.stops.push(s);
  }
  return [...cities.values()];
}

function groupRegions(cities: City[]): Region[] {
  const regions = new Map<string, Region>();
  for (const c of cities) {
    let region = regions.get(c.regionId);
    if (!region) {
      region = { id: c.regionId, name: c.continent, cities: [], stops: [] };
      regions.set(c.regionId, region);
    }
    region.cities.push(c);
    region.stops.push(...c.stops);
  }
  return [...regions.values()].sort((a, b) => b.stops.length - a.stops.length);
}

/** Trips: the same country within 12 days. Newest trip first, stops in visit order. */
function groupTrips(stops: Stop[]): Trip[] {
  const runs: Stop[][] = [];
  for (const s of [...stops].sort(oldestFirst)) {
    const run = runs.at(-1);
    const prev = run?.at(-1);
    if (
      run &&
      prev &&
      prev.country === s.country &&
      days(prev.visited, s.visited) <= TRIP_GAP_DAYS
    )
      run.push(s);
    else runs.push([s]);
  }
  return runs.map(toTrip).reverse();
}

function toTrip(stops: Stop[]): Trip {
  const first = stops[0]!;
  const places = [...new Set(stops.map((s) => s.city))];
  // The main city when it has more than half of the stops, else the country.
  const counts = places
    .map((p) => [p, stops.filter((s) => s.city === p).length] as const)
    .sort((a, b) => b[1] - a[1]);
  const name = counts[0]![1] * 2 > stops.length ? counts[0]![0] : first.country;
  const id = slugify(`${name}-${first.visited.slice(0, 7)}`);
  for (const s of stops) s.tripId = id;
  return { id, name, when: monthYear(first.visited), places, stops };
}
