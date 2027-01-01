// The stops of the reader tests: three regions, two trips, a stop with a story, one with no
// photo, one with no rating, and one with a title that is too long for a card.
import type { TourStop } from '../app/utils/tour';

const stop = (over: Partial<TourStop> & { slug: string }): TourStop => ({
  title: over.slug,
  rating: '4',
  visited: '2026-01-01',
  caption: 'A flat white by the window. #worldcoffeetour',
  city: 'Toronto',
  country: 'Canada',
  continent: 'North America',
  lat: 43.65,
  lng: -79.38,
  ig: null,
  photos: ['/og.png'],
  storyHtml: null,
  ...over,
});

const TOKYO = {
  city: 'Tokyo',
  country: 'Japan',
  continent: 'Asia',
  lat: 35.68,
  lng: 139.69,
};
const LISBON = {
  city: 'Lisbon',
  country: 'Portugal',
  continent: 'Europe',
  lat: 38.72,
  lng: -9.14,
};

/** Oldest first, as the deck shows them. */
export const STOPS: TourStop[] = [
  stop({
    slug: '2024-01-18-glitch-coffee',
    title: 'Glitch Coffee',
    visited: '2024-01-18',
    rating: '5+',
    ...TOKYO,
    caption: 'A pour over that tastes of blueberries.',
    storyHtml:
      '<p>I found it on a side street in Jimbocho.</p><h2>The cup</h2><p>A washed Ethiopian, as a pour over.</p>',
    photos: ['/og.png', '/joe.jpg'],
    ig: 'https://www.instagram.com/p/glitch/',
  }),
  stop({
    slug: '2024-01-20-koffee-mameya',
    title: 'Koffee Mameya',
    visited: '2024-01-20',
    rating: '5',
    ...TOKYO,
  }),
  stop({
    slug: '2025-05-03-fabrica',
    title: 'Fábrica',
    visited: '2025-05-03',
    ...LISBON,
    photos: [],
  }),
  stop({
    slug: '2025-05-05-the-longest-name',
    title: 'The very small coffee bar behind the old tram depot in Alcântara',
    visited: '2025-05-05',
    ...LISBON,
    rating: null,
  }),
  stop({
    slug: '2026-07-01-pilot',
    title: 'Pilot',
    visited: '2026-07-01',
    rating: '3',
  }),
  stop({
    slug: '2026-07-04-sam-james',
    title: 'Sam James',
    visited: '2026-07-04',
    rating: '1',
  }),
];

export const COMMENTS = [
  {
    stop: '2024-01-18-glitch-coffee',
    name: 'Mika',
    body: 'The staff let me smell each bean.',
    state: 'approved' as const,
  },
  {
    stop: '2024-01-20-koffee-mameya',
    name: 'Ana',
    body: 'Go before ten, or you stand in line.',
    state: 'pending' as const,
  },
  {
    stop: '2024-01-20-koffee-mameya',
    name: 'Spam Bot',
    body: 'Cheap watches.',
    state: 'pending' as const,
  },
];

export const SUGGESTIONS = [
  { name: 'Hatch', city: 'Toronto', order: 'The cold brew' },
  { name: 'Timothy Oulton', city: 'Porto', order: '' },
];
