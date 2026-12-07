// The map stage of the prototypes (MapLibre, the engine of Meridian). One map lives for the
// whole visit; the routes only move the camera. Each pin is a link to its stop page.
import * as maplibregl from '../maplibre-gl.mjs';
import { currentTheme, onTheme } from './theme.js';

// The CARTO basemaps of the old site: Dark Matter, and Positron for the light theme.
const STYLES = {
  dark: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
  light: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
};
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

export function createStage(container, { tour, router, globe = true, interactive = true, pinClass = 'cup-pin' } = {}) {
  maplibregl.setWorkerUrl(new URL('../maplibre-gl-worker.mjs', import.meta.url).href);
  const map = new maplibregl.Map({
    container,
    style: STYLES[currentTheme()] ?? STYLES.dark,
    bounds: bounds(tour.stops),
    fitBoundsOptions: { padding: 40 },
    interactive,
    cooperativeGestures: interactive && matchMedia('(pointer: coarse)').matches,
    attributionControl: { compact: true },
  });
  map.on('load', () => container.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
  // Each new style (the first one, or a theme swap) needs the globe, the atmosphere and the
  // layers of the variation again (`onStyle`). The pins are DOM markers: they stay.
  const styleHooks = [];
  map.on('style.load', () => {
    if (globe) map.setProjection({ type: 'globe' });
    setSky(map);
    for (const fn of styleHooks) fn(map);
  });
  onTheme((theme) => map.setStyle(STYLES[theme], { diff: false }));
  if (interactive) map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

  const pins = addPins(map, tour, router, pinClass);

  const stage = {
    map,
    maplibregl,
    /** Moves the camera: `{ stops }` fits them, or `{ center, zoom }`. Reduced motion jumps. */
    go(target) {
      const to = cameraFor(map, target);
      if (!to) return;
      if (reduced.matches) map.jumpTo(to);
      else map.flyTo({ ...to, duration: target.duration ?? 1600, essential: false });
    },
    /** Lights these stops and dims the rest; null shows all. */
    focus(slugs) {
      for (const [slug, el] of pins) el.classList.toggle('is-dim', Boolean(slugs) && !slugs.has(slug));
    },
    highlight(slug) {
      for (const [key, el] of pins) el.classList.toggle('is-active', key === slug);
    },
    /** Runs `fn(map)` now (when the style is there) and after each style swap. */
    onStyle(fn) {
      styleHooks.push(fn);
      if (map.isStyleLoaded()) fn(map);
    },
    whenReady: new Promise((done) => (map.loaded() ? done() : map.once('load', done))),
  };
  return stage;
}

/** A thin atmosphere at globe zoom that fades out as the map comes close. */
function setSky(map) {
  const light = currentTheme() === 'light';
  map.setSky?.({
    'sky-color': light ? '#cfe3f2' : '#1b2430',
    'horizon-color': light ? '#f3e6d4' : '#3a2c1f',
    'fog-color': light ? '#f5efe6' : '#0a0a0a',
    'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 7, 0],
  });
}

/** One link pin for each stop: a cup, or the first photo for `photo-pin`. */
function addPins(map, tour, router, pinClass) {
  const pins = new Map();
  for (const s of tour.stops) {
    const a = document.createElement('a');
    a.className = pinClass;
    a.href = router.href('stop', s.slug);
    a.setAttribute('aria-label', `${s.title}, ${s.city}`);
    const photo = pinClass === 'photo-pin' && s.photos[0];
    a.innerHTML = photo ? `<img src="${photo}" alt="" loading="lazy">` : '<span aria-hidden="true">☕</span>';
    new maplibregl.Marker({ element: a }).setLngLat([s.lng, s.lat]).addTo(map);
    pins.set(s.slug, a);
  }
  return pins;
}

const NO_PADDING = { top: 0, bottom: 0, left: 0, right: 0 };

function cameraFor(map, target) {
  const { stops } = target;
  let camera = target;
  if (stops?.length === 1) camera = { center: [stops[0].lng, stops[0].lat], zoom: target.zoom ?? 14 };
  else if (stops) camera = map.cameraForBounds(bounds(stops), { padding: target.padding ?? 60, maxZoom: target.maxZoom ?? 13 });
  if (!camera) return null;
  // A padding object offsets a single point (it keeps a card clear); bounds already used it.
  const single = !stops || stops.length === 1;
  const padding = single && typeof target.padding === 'object' ? target.padding : NO_PADDING;
  return { center: camera.center, zoom: camera.zoom, pitch: target.pitch ?? 0, bearing: target.bearing ?? 0, padding };
}

export function bounds(stops) {
  const b = new maplibregl.LngLatBounds();
  for (const s of stops) b.extend([s.lng, s.lat]);
  return b;
}
