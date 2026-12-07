// The shell of the prototype site: header, palette, router, and the parts that the three
// variations share (stop cards, the stop detail, comments, Scribe "more like this").
import { loadTour, esc, stamp } from './data.js';
import { createSearch } from './search.js';
import { createRouter } from './router.js';
import { createPalette, remember } from './palette.js';
import { commentsHTML, bindComments, suggestCommand, toast } from './community.js';
import { initTheme, toggleTheme } from './theme.js';
import { createDock } from './dock.js';

export async function boot(variant) {
  const base = document.body.dataset.base;
  const assets = new URL('../', import.meta.url).href;
  const tour = await loadTour(assets);
  const search = createSearch(tour);
  document.body.insertAdjacentHTML('afterbegin', headerHTML(base, variant));
  const main = document.getElementById('main');
  const ctx = { tour, search, main, base, variant };

  ctx.router = createRouter({
    base,
    render: async (route, opts) => {
      document.body.dataset.route = route.name;
      if (route.name === 'stop') remember(route.param);
      if (route.name === 'about') return about(ctx);
      placeDock(ctx, route);
      return variant.render(route, ctx, opts);
    },
  });
  ctx.palette = createPalette({ tour, search, router: ctx.router, actions: () => actions(ctx) });
  document.getElementById('open-search').addEventListener('click', () => ctx.palette.open());
  document.getElementById('theme-toggle').addEventListener('click', toggleTheme);
  initTheme();
  ctx.dock = createDock(ctx);
  await variant.setup?.(ctx);
  await ctx.router.start();
}

function actions(ctx) {
  const { router, tour } = ctx;
  const route = router.current();
  const stop = route.name === 'stop' ? tour.bySlug.get(route.param) : null;
  return [
    stop && { label: 'Comment on this stop', key: 'c', run: () => document.querySelector('#comments textarea')?.focus() },
    suggestCommand(tour),
    { label: 'Take me to a random stop', key: 'r', run: () => router.go(router.href('stop', tour.stops[Math.floor(Math.random() * tour.stops.length)].slug)) },
    { label: 'Copy the link to this page', run: () => navigator.clipboard?.writeText(location.href).then(() => toast('Link copied.')) },
    { label: 'Go to the start of the tour', run: () => router.go(router.href('home')) },
    { label: 'About the tour', run: () => router.go(router.href('about')) },
  ].filter(Boolean);
}

function headerHTML(base, variant) {
  const link = (v, label) =>
    `<a href="../${v}/"${v === variant.id ? ' aria-current="page"' : ''} title="${label}">${v.toUpperCase()}</a>`;
  return `<a class="skip" href="#main">Skip to content</a>
  <header class="wct-header proto-header">
    <a class="wct-brand" href="${base}"><i aria-hidden="true"></i><span>World Coffee Tour</span></a>
    <button class="search-btn" id="open-search" type="button" aria-label="Search, or press Command K">
      <span aria-hidden="true">⌕</span><span class="search-label">Search cafes, cities…</span><kbd>⌘K</kbd>
    </button>
    <nav class="wct-nav" aria-label="Main"><a href="${base}">Tour</a><a href="${base}about">About</a></nav>
    <button class="theme-btn" id="theme-toggle" type="button" aria-label="Switch theme"><span class="sun" aria-hidden="true">☀</span><span class="moon" aria-hidden="true">☾</span></button>
    <nav class="variants" aria-label="Prototype variations">${link('v1', 'Chapters')}${link('v2', 'Journal')}${link('v3', 'Globe')}</nav>
  </header>
  <p id="route-live" class="sr-only" aria-live="polite"></p>
  <main id="main" class="proto-main"></main>`;
}

/**
 * The set of stops of a trip, city or region route, with the words for its heading.
 * Null for an unknown id. The variations play a set the same way as the whole tour.
 */
export function setFor(ctx, route) {
  const { tour } = ctx;
  if (route.name === 'trip') {
    const t = tour.trips.find((x) => x.id === route.param);
    return t && { kind: 'trip', id: t.id, title: t.name, kicker: `Trip · ${t.when}`, stops: t.stops };
  }
  if (route.name === 'city') {
    const c = tour.cities.find((x) => x.id === route.param);
    return c && { kind: 'city', id: c.id, title: c.city, kicker: `${c.continent} · ${c.country}`, stops: c.stops };
  }
  if (route.name === 'region') {
    const r = tour.regions.find((x) => x.id === route.param);
    return r && { kind: 'region', id: r.id, title: r.name, kicker: `Region · ${r.cities.length} cities`, stops: r.stops };
  }
  return null;
}

/** The Regions strip follows the page: the region (and city) of the route. */
function placeDock(ctx, route) {
  const { tour, dock } = ctx;
  if (!dock) return;
  const stop = route.name === 'stop' && tour.bySlug.get(route.param);
  const city = route.name === 'city' && tour.cities.find((c) => c.id === route.param);
  if (stop) dock.place(tour.cities.find((c) => c.id === stop.cityId)?.regionId ?? null, stop.cityId);
  else if (city) dock.place(city.regionId, city.id);
  else dock.place(route.name === 'region' ? route.param : null, null);
  const set = setFor(ctx, route);
  dock.span(set ? new Set(set.stops.map((s) => s.slug)) : null);
  if (stop) dock.mark(stop.slug);
}

function about(ctx) {
  const { tour, main } = ctx;
  const countries = new Set(tour.stops.map((s) => s.country)).size;
  main.innerHTML = `<article class="about page">
    <span class="kicker">About</span>
    <h1 class="display">A cup in every city</h1>
    <p class="lede">Joe has posted a coffee stop from his travels since 2015: ${tour.stops.length} stops in ${tour.cities.length} cities and ${countries} countries so far.</p>
    <p>Each stop gets one to five cups. A <b>5+</b> is a cafe that he would fly back for. Press <kbd>⌘K</kbd> or <kbd>/</kbd> on any page to search the tour or to suggest a cafe.</p>
  </article>`;
  ctx.variant.onPage?.('about', ctx);
  return 'About';
}

export const ratingHTML = (r) =>
  r ? `<span class="crema" data-r="${esc(r)}" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span class="sr-only">${esc(r)} of 5 cups</span>` : '';

export function cardHTML(ctx, s, { compact = false } = {}) {
  const img = s.photos[0] ? `<img src="${esc(s.photos[0])}" alt="" loading="lazy" decoding="async">` : '';
  return `<a class="stop${compact ? ' stop-compact' : ''}" href="${ctx.router.href('stop', s.slug)}" data-slug="${esc(s.slug)}" style="view-transition-name: stop-${esc(s.slug.replace(/[^a-z0-9-]/gi, ''))}">
    <div class="photo">${img}</div>${s.rating ? `<span class="chip">${ratingHTML(s.rating)}</span>` : ''}
    <div class="cap"><h3>${esc(s.title)}</h3><small>${esc(s.city.toUpperCase())} · ${stamp(s.visited)}</small></div></a>`;
}

/** The body of a stop: the caption, the facts, the gallery, comments and Scribe suggestions. */
export function stopDetailHTML(ctx, s) {
  const trip = ctx.tour.trips.find((t) => t.id === s.tripId);
  return `<div class="detail">
    <article class="story"><p class="drop">${esc(s.caption)}</p>
      ${s.ig ? `<p><a class="mono small-link" href="${esc(s.ig)}" target="_blank" rel="noopener">See the post on Instagram ↗</a></p>` : ''}
    </article>
    <aside class="facts-card tile">
      <span class="kicker">The cafe</span>
      <dl class="facts"><dt>Where</dt><dd><a href="${ctx.router.href('city', s.cityId)}">${esc(s.city)}</a>, ${esc(s.country)}</dd>
      <dt>Visited</dt><dd>${stamp(s.visited)}</dd>
      ${trip ? `<dt>Trip</dt><dd><a href="${ctx.router.href('trip', trip.id)}">${esc(trip.name)} · ${esc(trip.when)}</a></dd>` : ''}
      <dt>Rating</dt><dd>${s.rating ? `${ratingHTML(s.rating)} <span class="mono">${esc(s.rating)}</span>` : 'Not rated'}</dd></dl>
    </aside>
  </div>
  ${s.photos.length > 1 ? `<section class="gallery" aria-label="Photos">${s.photos.map((p) => `<img src="${esc(p)}" alt="" loading="lazy" decoding="async">`).join('')}</section>` : ''}
  <section class="related" aria-labelledby="related-h"><h2 class="display" id="related-h">More like this</h2><p class="muted mono related-by">Suggested by Scribe</p><div class="rail related-rail"></div></section>
  ${commentsHTML(s)}`;
}

export async function bindStopDetail(ctx, s) {
  bindComments(ctx.main, s);
  const hits = await ctx.search.related(s);
  const rail = ctx.main.querySelector('.related-rail');
  if (rail) rail.innerHTML = hits.map((h) => cardHTML(ctx, ctx.tour.bySlug.get(h.id), { compact: true })).join('');
}

export function missing(ctx) {
  ctx.main.innerHTML = `<div class="page empty card"><h1 class="display">This page is not on the tour.</h1><p class="muted">Press <kbd>⌘K</kbd> to search, or go back to the tour.</p><a class="btn" href="${ctx.base}">Back to the tour</a></div>`;
  return 'Not found';
}
