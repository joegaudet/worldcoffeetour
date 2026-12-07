// Helpers of the tour map. They run on the server and in the browser.
import type { Pin, StopPage } from 'worldcoffeetour/types';

export type Bounds = [[number, number], [number, number]];

/** The south-west and north-east corners ([lng, lat]) of the pins. */
export function boundsOf(pins: readonly Pin[]): Bounds {
  const lngs = pins.map((p) => p.lng);
  const lats = pins.map((p) => p.lat);
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
}

/** The dark CARTO basemap of the old site, as a MapLibre vector style. */
export const MAP_STYLE =
  'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

/** The pin of one stop page: none when the stop has no location. */
export function pinsOf(stop: StopPage): Pin[] {
  if (stop.lat == null || stop.lng == null) return [];
  const place = [stop.city, stop.country].filter(Boolean).join(', ');
  return [
    {
      slug: stop.slug,
      title: stop.title,
      place,
      rating: stop.rating,
      lat: stop.lat,
      lng: stop.lng,
    },
  ];
}
