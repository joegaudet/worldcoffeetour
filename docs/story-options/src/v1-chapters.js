// Variation 1 · Chapters, on the globe. City chapters scroll over the globe; the chapter in view
// flies there (tilted), lights the route up to it, marks the bottom bar and becomes the URL
// (/city/<id>). Trips and regions play only their own chapters. A stop opens in a panel.
import { createStage } from './map.js';
import { esc, stamp } from './data.js';
import { cardHTML, ratingHTML, stopDetailHTML, bindStopDetail, missing, setFor } from './shell.js';

const mobile = matchMedia('(width <= 768px)');
let stage;
let observer;
let playing = null; // The key of the story in the page: 'all', or 'trip:<id>' / 'region:<id>'.
let lightRoute = () => {};

export default {
  id: 'v1',
  name: 'Chapters',

  async setup(ctx) {
    document.body.insertAdjacentHTML('afterbegin', '<div class="v1-stage globe-space" id="stage" aria-hidden="true"></div>');
    stage = createStage(document.getElementById('stage'), { tour: ctx.tour, router: ctx.router, interactive: false });
    await stage.whenReady;
    addRoute(ctx);
  },

  async render(route, ctx) {
    if (route.name === 'stop') return openStop(ctx, ctx.tour.bySlug.get(route.param));
    closePanel();
    if (route.name === 'home') return story(ctx, null, null);
    // A city is a chapter of the whole story; a trip or a region is a story of its own.
    if (route.name === 'city') return story(ctx, null, route.param);
    const set = setFor(ctx, route);
    return set ? story(ctx, set, null) : missing(ctx);
  },

  /** A mark on the timeline: the chapter of its city. */
  onTimeline(stop, ctx) {
    ctx.router.go(ctx.router.href('city', stop.cityId));
  },
};

const pad = () => (mobile.matches ? { top: 60, bottom: innerHeight * 0.6, left: 20, right: 20 } : { top: 80, bottom: 100, left: Math.min(innerWidth * 0.46, 640), right: 80 });
const worldView = () => ({ center: [-40, 22], zoom: mobile.matches ? 0.55 : 1.35, padding: pad(), duration: 2200 });

function story(ctx, set, cityId) {
  const { tour, main } = ctx;
  const key = set ? `${set.kind}:${set.id}` : 'all';
  if (playing !== key || !main.querySelector('.v1-story')) {
    playing = key;
    const stops = set?.stops ?? tour.stops;
    const slugs = new Set(stops.map((s) => s.slug));
    const cities = tour.cities.filter((c) => c.stops.some((s) => slugs.has(s.slug)));
    main.innerHTML = `<div class="v1-story">
      ${introHTML(ctx, set, stops, cities)}
      ${cities.map((c) => chapter(ctx, c, c.stops.filter((s) => slugs.has(s.slug)))).join('')}
      <section class="v1-step v1-end" data-step="end"><div class="v1-card"><h2 class="display">That's the tour so far.</h2><p class="muted">Know a cafe Joe should visit?</p><button class="btn primary" type="button" data-suggest>Suggest a cafe</button></div></section>
    </div>
    <nav class="v1-rail" aria-label="Chapters">${cities.map((c) => `<a href="${ctx.router.href('city', c.id)}" data-rail="${c.id}" title="${esc(c.city)}"><span class="sr-only">${esc(c.city)}</span></a>`).join('')}</nav>`;
    main.querySelector('[data-suggest]').addEventListener('click', () => ctx.palette.start('Suggest a cafe to Joe'));
    watch(ctx, set, stops);
  }
  return jumpTo(main, tour, cityId, set);
}

function introHTML(ctx, set, stops, cities) {
  const { tour, router } = ctx;
  return `<section class="v1-step is-active" data-step="intro"><div class="v1-card v1-intro">
    <span class="kicker">${set ? esc(set.kicker) : 'Since 2015'}</span>
    <h1 class="display">${set ? esc(set.title) : `${tour.stops.length} stops`}</h1>
    <p class="muted">${stops.length} stops in ${cities.length} ${cities.length === 1 ? 'city' : 'cities'}. Scroll to travel, or press <kbd>⌘K</kbd>.</p>
    ${set ? `<a class="btn small" href="${router.href('home')}">← The whole tour</a>` : tripChips(ctx)}
  </div></section>`;
}

/** A city URL scrolls the story to its chapter; the page keeps that scroll. */
function jumpTo(main, tour, cityId, set) {
  const city = cityId && tour.cities.find((c) => c.id === cityId);
  const target = city && main.querySelector(`#city-${CSS.escape(cityId)}`);
  if (!target) return set ? set.title : 'The tour';
  requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
  return { title: city.city, keepScroll: true, focus: target.querySelector('h2') };
}

function tripChips(ctx) {
  return `<div class="v1-trips" aria-label="Trips">${ctx.tour.trips
    .slice(0, 8)
    .map((t) => `<a class="btn small" href="${ctx.router.href('trip', t.id)}">${esc(t.name)} <span class="mono muted">${esc(t.when)}</span></a>`)
    .join('')}</div>`;
}

function chapter(ctx, c, stops) {
  return `<section class="v1-step" data-step="${c.id}" id="city-${c.id}"><div class="v1-card">
    <span class="kicker">${esc(c.continent)} · ${esc(c.country)}</span>
    <h2 class="display">${esc(c.city)} <sup class="mono muted">${stops.length}</sup></h2>
    <div class="v1-rail-cards">${stops.map((s) => cardHTML(ctx, s, { compact: true })).join('')}</div>
  </div></section>`;
}

/** One observer: the step across the middle of the screen drives the globe, the bar and the URL. */
function watch(ctx, set, stops) {
  observer?.disconnect();
  observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries) if (e.isIntersecting) enter(ctx, set, stops, e.target.dataset.step);
    },
    { rootMargin: '-50% 0px -49% 0px' },
  );
  for (const el of ctx.main.querySelectorAll('.v1-step')) observer.observe(el);
}

function enter(ctx, set, stops, step) {
  const { tour, router, main, dock } = ctx;
  for (const el of main.querySelectorAll('.v1-step')) el.classList.toggle('is-active', el.dataset.step === step);
  for (const el of main.querySelectorAll('[data-rail]')) el.toggleAttribute('aria-current', el.dataset.rail === step);
  const city = tour.cities.find((c) => c.id === step);
  if (!city) {
    stage.focus(set ? new Set(stops.map((s) => s.slug)) : null);
    stage.go(set ? { stops, padding: pad(), maxZoom: 6, duration: 2200 } : worldView());
    lightRoute([]);
    dock.mark(null);
    if (!set && step === 'intro' && router.current().name === 'city') history.replaceState(history.state, '', router.href('home'));
    return;
  }
  const inView = set ? city.stops.filter((s) => stops.includes(s)) : city.stops;
  stage.focus(new Set(inView.map((s) => s.slug)));
  stage.go({ stops: inView, padding: pad(), maxZoom: 14, pitch: 48, bearing: -14, duration: 2400 });
  lightRoute(inView);
  dock.mark(inView[0].slug);
  dock.place(city.regionId, city.id);
  // The chapter in view is the URL: a shareable link to this place in the story.
  if (!set) history.replaceState(history.state, '', router.href('city', city.id));
}

/** The route of the tour (visit order), lit up to the newest stop in view. */
function addRoute(ctx) {
  const ordered = [...ctx.tour.stops].sort((a, b) => a.visited.localeCompare(b.visited));
  const line = (coords) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: coords } });
  let lit = [];
  stage.onStyle((map) => {
    const light = document.documentElement.dataset.theme === 'light';
    map.addSource('route', { type: 'geojson', data: line(ordered.map((s) => [s.lng, s.lat])) });
    map.addSource('route-lit', { type: 'geojson', lineMetrics: true, data: line(lit) });
    map.addLayer({ id: 'route', type: 'line', source: 'route', paint: { 'line-color': light ? '#c9b49a' : '#4a3a2a', 'line-width': 1.2, 'line-dasharray': [2, 3] } });
    map.addLayer({
      id: 'route-lit',
      type: 'line',
      source: 'route-lit',
      layout: { 'line-cap': 'round' },
      paint: { 'line-width': 2.4, 'line-gradient': ['interpolate', ['linear'], ['line-progress'], 0, light ? '#d9b48c' : '#5a3a1a', 1, light ? '#8a4f1c' : '#f3dcc2'] },
    });
  });
  lightRoute = (stops) => {
    const newest = stops.reduce((m, s) => (s.visited > m ? s.visited : m), '');
    const coords = newest ? ordered.filter((s) => s.visited <= newest).map((s) => [s.lng, s.lat]) : [];
    lit = coords.length > 1 ? coords : [];
    stage.map.getSource('route-lit')?.setData(line(lit));
  };
}

/** A stop: a panel over the globe; the map dives to the cafe. */
function openStop(ctx, s) {
  if (!s) return missing(ctx);
  if (!ctx.main.querySelector('.v1-story')) story(ctx, null, null);
  let panel = document.getElementById('v1-panel');
  if (!panel) {
    document.body.insertAdjacentHTML('beforeend', '<div class="v1-panel" id="v1-panel" role="dialog" aria-modal="false" aria-labelledby="v1-stop-title"></div>');
    panel = document.getElementById('v1-panel');
  }
  panel.innerHTML = `<div class="v1-panel-inner page">
    <a class="btn small v1-close" href="${ctx.router.href('city', s.cityId)}" aria-label="Close and go back to ${esc(s.city)}">← ${esc(s.city)}</a>
    <div class="v1-hero" style="view-transition-name: stop-${esc(s.slug.replace(/[^a-z0-9-]/gi, ''))}">${s.photos[0] ? `<img src="${esc(s.photos[0])}" alt="">` : ''}</div>
    <span class="kicker">${esc(s.continent)} · ${esc(s.country)}</span>
    <h1 class="display" id="v1-stop-title">${esc(s.title)}</h1>
    <p class="mono muted v1-meta">${ratingHTML(s.rating)} ${esc(s.city.toUpperCase())} · ${stamp(s.visited)}</p>
    ${stopDetailHTML(ctx, s)}
  </div>`;
  panel.scrollTop = 0;
  document.body.classList.add('v1-has-panel');
  stage.focus(new Set([s.slug]));
  stage.highlight(s.slug);
  const offset = mobile.matches ? { top: 40, bottom: innerHeight * 0.72, left: 0, right: 0 } : { top: 0, bottom: 0, left: 0, right: Math.min(innerWidth * 0.5, 720) };
  stage.go({ center: [s.lng, s.lat], zoom: 15.5, pitch: 55, bearing: 20, padding: offset, duration: 2400 });
  bindStopDetail({ ...ctx, main: panel }, s);
  return { title: s.title, keepScroll: true, focus: panel.querySelector('h1') };
}

function closePanel() {
  document.body.classList.remove('v1-has-panel');
  stage?.highlight(null);
}
