// Shared code of the four map prototypes. Plain MapLibre here; the chosen option is built
// with Meridian in the Ember app. No scroll listeners: IntersectionObserver only.
import * as maplibregl from './maplibre-gl.mjs';

maplibregl.setWorkerUrl(new URL('./maplibre-gl-worker.mjs', import.meta.url).href);

export const STYLE = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
export const mobile = matchMedia('(max-width: 768px)');

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
export const stamp = (iso) => {
  const [y, m, d] = iso.split('-');
  return `${MONTHS[m - 1]} ${Number(d)} ${y}`;
};
const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export async function loadStops() {
  const res = await fetch(new URL('./stops.json', import.meta.url));
  return res.json();
}

/** Cities: the city with the latest stop first, stops newest first. */
export function groupByCity(stops) {
  const groups = new Map();
  for (const s of stops) {
    const key = `${s.city}|${s.country}`;
    if (!groups.has(key))
      groups.set(key, { id: `city-${groups.size}`, city: s.city, country: s.country, continent: s.continent, stops: [] });
    groups.get(key).stops.push(s);
  }
  return [...groups.values()];
}

export function boundsOf(stops) {
  const b = new maplibregl.LngLatBounds();
  for (const s of stops) b.extend([s.lng, s.lat]);
  return b;
}

export function createMap(container, { interactive = true, cooperative = false, world = [] } = {}) {
  const map = new maplibregl.Map({
    container,
    style: STYLE,
    bounds: world.length ? boundsOf(world) : undefined,
    fitBoundsOptions: { padding: 40 },
    interactive,
    cooperativeGestures: cooperative,
    attributionControl: { compact: true },
  });
  // The credits start folded on small maps; the (i) button opens them.
  map.on('load', () => container.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
  if (interactive) map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  return map;
}

/** Moves the camera. With reduced motion it jumps; else it flies. */
export function go(map, target) {
  if (target.bounds) {
    const camera = map.cameraForBounds(target.bounds, { padding: target.padding ?? 60, maxZoom: target.maxZoom ?? 13 });
    if (!camera) return;
    Object.assign(target, camera);
  }
  const camera = { center: target.center, zoom: target.zoom, pitch: target.pitch ?? 0, bearing: target.bearing ?? 0 };
  if (reducedMotion.matches) map.jumpTo(camera);
  else map.flyTo({ ...camera, duration: target.duration ?? 1400, essential: false });
}

export const cityTarget = (group, extra = {}) =>
  group.stops.length === 1
    ? { center: [group.stops[0].lng, group.stops[0].lat], zoom: 14, ...extra }
    : { bounds: boundsOf(group.stops), maxZoom: 14, ...extra };

/** One keyboard-reachable cup pin for each stop. `onSelect(stop)` on click or Enter. */
export function addPins(map, stops, onSelect) {
  const pins = new Map();
  for (const s of stops) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'cup-pin';
    el.textContent = '☕';
    el.setAttribute('aria-label', `${s.title}, ${s.city}`);
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      onSelect?.(s);
    });
    new maplibregl.Marker({ element: el }).setLngLat([s.lng, s.lat]).addTo(map);
    pins.set(s.slug, el);
  }
  return {
    highlight(slug) {
      for (const [key, el] of pins) el.classList.toggle('is-active', key === slug);
    },
    dim(slugs) {
      for (const [key, el] of pins) el.classList.toggle('is-dim', slugs && !slugs.has(key));
    },
  };
}

export function popup(map, s) {
  return new maplibregl.Popup({ offset: 18, className: 'cup-popup', maxWidth: '16rem' })
    .setLngLat([s.lng, s.lat])
    .setHTML(
      `<div class="cup-popup-body"><strong>${esc(s.title)}</strong><span class="mono">${esc(s.city)}, ${esc(s.country)}</span><a href="/coffee/${encodeURIComponent(s.slug)}/">Read the stop →</a></div>`,
    )
    .addTo(map);
}

export function cardHTML(s) {
  const rating = s.rating
    ? `<span class="chip"><span class="crema" data-r="${esc(s.rating)}" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span class="sr-only">${esc(s.rating)} of 5 cups</span></span>`
    : '';
  const img = s.photo ? `<img src="${esc(s.photo)}" alt="" loading="lazy" decoding="async">` : '';
  return `<a class="stop" href="/coffee/${encodeURIComponent(s.slug)}/" data-slug="${esc(s.slug)}"><div class="photo">${img}</div>${rating}<div class="cap"><h4>${esc(s.title)}</h4><small>${esc(s.city.toUpperCase())} · ${stamp(s.visited)}</small></div></a>`;
}

export function cityHTML(g, { tag = 'section', cls = 'city' } = {}) {
  return `<${tag} class="${cls}" id="${g.id}" data-city="${g.id}" aria-labelledby="${g.id}-h"><div class="city-head"><span class="kicker">${esc(g.continent)} · ${esc(g.country)}</span><h2 class="display" id="${g.id}-h">${esc(g.city)} <sup class="mono muted">${g.stops.length}</sup></h2></div><div class="rail">${g.stops.map(cardHTML).join('')}</div></${tag}>`;
}

/**
 * Calls `onActive(id)` with the section that crosses a line at `line` (0–1) of the viewport.
 * One observer, no scroll handler.
 */
export function watchSections(elements, onActive, line = 0.4) {
  let current = null;
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting && e.target.dataset.city !== current) {
          current = e.target.dataset.city;
          onActive(current, e.target);
        }
      }
    },
    { rootMargin: `-${line * 100}% 0px -${(1 - line) * 100 - 1}% 0px` },
  );
  for (const el of elements) io.observe(el);
  return io;
}

/** Card hover or focus flies to the cafe; leaving goes back after a pause. Fine pointers only. */
export function hoverToFly(root, stopsBySlug, { onEnter, onLeave }) {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  let timer;
  const enter = (e) => {
    const card = e.target.closest?.('.stop[data-slug]');
    if (!card) return;
    clearTimeout(timer);
    onEnter(stopsBySlug.get(card.dataset.slug), card);
  };
  const leave = (e) => {
    if (!e.target.closest?.('.stop[data-slug]')) return;
    clearTimeout(timer);
    timer = setTimeout(onLeave, 600);
  };
  root.addEventListener('pointerover', enter);
  root.addEventListener('focusin', enter);
  root.addEventListener('pointerout', leave);
  root.addEventListener('focusout', leave);
}

export function header(active) {
  return `<header class="wct-header"><a class="wct-brand" href="./"><i aria-hidden="true"></i>World Coffee Tour</a><nav class="wct-nav" aria-label="Options">${['a', 'b', 'c', 'd']
    .map((k) => `<a href="./option-${k}.html"${k === active ? ' aria-current="page"' : ''}><span class="lab-long">Option </span>${k.toUpperCase()}</a>`)
    .join('')}</nav></header>`;
}
