// Variation 2 · Journal. A travel journal beside a framed map window. The story is told by trip
// (newest first); each stop is an entry with its photo. The entry in view flies the map to the
// cafe and the trip in view draws its route and becomes the URL (/trip/<id>). Stop pages keep
// the same window: the entry opens in place of the journal, the map stays.
import { createStage } from './map.js';
import { esc, stamp } from './data.js';
import { ratingHTML, stopDetailHTML, bindStopDetail, missing } from './shell.js';

const mobile = matchMedia('(width <= 900px)');

let stage;
let observer;

export default {
  id: 'v2',
  name: 'Journal',

  async setup(ctx) {
    ctx.main.insertAdjacentHTML('beforebegin', '<div class="v2-window globe-space" id="stage" role="region" aria-label="Map"><span class="crumb v2-crumb" aria-live="polite"></span></div>');
    stage = createStage(document.getElementById('stage'), { tour: ctx.tour, router: ctx.router, pinClass: 'photo-pin' });
    await stage.whenReady;
    addTripRoute();
  },

  async render(route, ctx) {
    const { tour } = ctx;
    observer?.disconnect();
    if (route.name === 'stop') return entryPage(ctx, tour.bySlug.get(route.param));
    if (route.name === 'home') return journal(ctx, tour.trips, null);
    if (route.name === 'trip') {
      const trip = tour.trips.find((t) => t.id === route.param);
      return trip ? journal(ctx, tour.trips, trip) : missing(ctx);
    }
    if (route.name === 'region') {
      const region = tour.regions.find((r) => r.id === route.param);
      if (!region) return missing(ctx);
      const trips = tour.trips.map((t) => ({ ...t, stops: t.stops.filter((s) => s.cityId && region.cities.some((c) => c.id === s.cityId)) })).filter((t) => t.stops.length);
      return journal(ctx, trips, null, region);
    }
    if (route.name === 'city') {
      const city = tour.cities.find((c) => c.id === route.param);
      return city ? cityPage(ctx, city) : missing(ctx);
    }
    return missing(ctx);
  },

  /** A mark on the timeline: scroll to its entry when the journal shows it, else open the stop. */
  onTimeline(stop, ctx) {
    const entry = ctx.main.querySelector(`.v2-entry[data-slug="${CSS.escape(stop.slug)}"]`);
    if (entry) entry.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    else ctx.router.go(ctx.router.href('stop', stop.slug));
  },

  onPage() {
    observer?.disconnect();
    stage?.focus(null);
  },
};

const crumb = (text) => (document.querySelector('.v2-crumb').textContent = text);

function journal(ctx, trips, jump, region = null) {
  const { main } = ctx;
  const count = trips.reduce((n, t) => n + t.stops.length, 0);
  main.innerHTML = `<div class="v2-journal">
    <header class="v2-head"><span class="kicker">${region ? 'Field notes · region' : 'Field notes · since 2015'}</span><h1 class="display">${region ? esc(region.name) : 'The World Coffee Tour'}</h1>
      <p class="muted">${count} stops on ${trips.length} trips. One cafe at a time.</p>
      <nav class="v2-index" aria-label="Trips">${trips.map((t) => `<a href="${ctx.router.href('trip', t.id)}">${esc(t.name)} <span class="mono muted">${esc(t.when)}</span></a>`).join('')}</nav></header>
    ${trips.map((t) => tripHTML(ctx, t)).join('')}
  </div>`;
  watch(ctx, region);
  if (jump) {
    const el = main.querySelector(`#trip-${CSS.escape(jump.id)}`);
    requestAnimationFrame(() => el?.scrollIntoView({ block: 'start' }));
    return { title: jump.name, keepScroll: true, focus: el?.querySelector('h2') };
  }
  return 'The journal';
}

function tripHTML(ctx, t) {
  return `<section class="v2-trip" id="trip-${t.id}" data-trip="${t.id}" aria-labelledby="trip-${t.id}-h">
    <div class="v2-trip-head"><span class="kicker">${esc(t.when)} · ${t.stops.length} ${t.stops.length === 1 ? 'stop' : 'stops'}</span>
      <h2 class="display" id="trip-${t.id}-h">${esc(t.name)}</h2><p class="mono muted">${t.places.map(esc).join(' → ')}</p></div>
    ${t.stops.map((s) => entryHTML(ctx, s)).join('')}
  </section>`;
}

function entryHTML(ctx, s) {
  const href = ctx.router.href('stop', s.slug);
  return `<article class="v2-entry" data-slug="${esc(s.slug)}">
    <a class="v2-photo" href="${href}" tabindex="-1" aria-hidden="true">${s.photos[0] ? `<img src="${esc(s.photos[0])}" alt="" loading="lazy" decoding="async">` : ''}</a>
    <div class="v2-text">
      <p class="mono muted v2-meta">${stamp(s.visited)} · ${esc(s.city)} ${ratingHTML(s.rating)}</p>
      <h3><a href="${href}">${esc(s.title)}</a></h3>
      <p class="v2-cap">${esc(s.caption.replace(/#\w+/g, '').slice(0, 220))}${s.caption.length > 220 ? '…' : ''}</p>
    </div>
  </article>`;
}

/** The entry in view flies the map; the trip in view draws its route and is the URL. */
function watch(ctx, region) {
  const { tour, router, main, dock } = ctx;
  let trip = null;
  observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        if (e.target.dataset.trip) {
          trip = tour.trips.find((t) => t.id === e.target.dataset.trip);
          stage.focus(new Set(trip.stops.map((s) => s.slug)));
          drawTrip(trip.stops);
          dock.span(new Set(trip.stops.map((x) => x.slug)));
          if (!region) history.replaceState(history.state, '', router.href('trip', trip.id));
        } else {
          const s = tour.bySlug.get(e.target.dataset.slug);
          for (const el of main.querySelectorAll('.v2-entry')) el.classList.toggle('is-active', el === e.target);
          stage.highlight(s.slug);
          dock.mark(s.slug);
          dock.place(tour.cities.find((c) => c.id === s.cityId).regionId, s.cityId);
          crumb(`${trip ? `${trip.name} · ` : ''}${s.city}`);
          flyToEntry(s);
        }
      }
    },
    { rootMargin: '-45% 0px -54% 0px' },
  );
  for (const el of main.querySelectorAll('.v2-trip, .v2-entry')) observer.observe(el);
  crumb(region ? region.name : 'Every trip');
  drawTrip([]);
  stage.focus(region ? new Set(region.stops.map((s) => s.slug)) : null);
  stage.go(region ? { stops: region.stops, padding: 50, maxZoom: 5 } : { center: [-50, 25], zoom: mobile.matches ? 0.4 : 0.9, duration: 1800 });
}

/** Far jumps show the globe on the way; near ones stay close. */
let last = null;
function flyToEntry(s) {
  const far = !last || Math.hypot(last.lng - s.lng, last.lat - s.lat) > 8;
  last = s;
  stage.go({ center: [s.lng, s.lat], zoom: 13.5, duration: far ? 2400 : 1400 });
}

let drawTrip = () => {};
function addTripRoute() {
  const line = (coords) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: coords } });
  let coords = [];
  stage.onStyle((map) => {
    const light = document.documentElement.dataset.theme === 'light';
    map.addSource('trip', { type: 'geojson', data: line(coords) });
    map.addLayer({ id: 'trip', type: 'line', source: 'trip', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': light ? '#9a5b25' : '#d4a574', 'line-width': 2, 'line-dasharray': [1, 2] } });
  });
  drawTrip = (stops) => {
    const sorted = [...stops].sort((a, b) => a.visited.localeCompare(b.visited)).map((s) => [s.lng, s.lat]);
    coords = sorted.length > 1 ? sorted : [];
    stage.map.getSource('trip')?.setData(line(coords));
  };
}

function entryPage(ctx, s) {
  if (!s) return missing(ctx);
  const trip = ctx.tour.trips.find((t) => t.id === s.tripId);
  ctx.main.innerHTML = `<article class="v2-journal v2-page">
    <a class="btn small" href="${ctx.router.href('trip', trip.id)}">← ${esc(trip.name)} · ${esc(trip.when)}</a>
    <div class="v2-page-photo" style="view-transition-name: stop-${esc(s.slug.replace(/[^a-z0-9-]/gi, ''))}">${s.photos[0] ? `<img src="${esc(s.photos[0])}" alt="">` : ''}</div>
    <p class="mono muted v2-meta">${stamp(s.visited)} · ${esc(s.city)}, ${esc(s.country)} ${ratingHTML(s.rating)}</p>
    <h1 class="display">${esc(s.title)}</h1>
    ${stopDetailHTML(ctx, s)}
    ${neighbours(ctx, trip, s)}
  </article>`;
  bindStopDetail(ctx, s);
  stage.focus(new Set(trip.stops.map((x) => x.slug)));
  stage.highlight(s.slug);
  drawTrip(trip.stops);
  last = s;
  crumb(`${trip.name} · ${s.city}`);
  stage.go({ center: [s.lng, s.lat], zoom: 15.5, pitch: 40, duration: 1800 });
  return s.title;
}

/** Previous and next entry of the same trip, so a trip reads like a journal. */
function neighbours(ctx, trip, s) {
  const i = trip.stops.indexOf(s);
  const link = (x, label) => (x ? `<a class="v2-nb" href="${ctx.router.href('stop', x.slug)}"><span class="kicker">${label}</span><b>${esc(x.title)}</b><span class="mono muted">${esc(x.city)}</span></a>` : '<span></span>');
  return `<nav class="v2-nbs" aria-label="This trip">${link(trip.stops[i - 1], '← Earlier')}${link(trip.stops[i + 1], 'Later →')}</nav>`;
}

function cityPage(ctx, city) {
  ctx.main.innerHTML = `<div class="v2-journal"><header class="v2-head"><span class="kicker">${esc(city.continent)} · ${esc(city.country)}</span>
    <h1 class="display">${esc(city.city)}</h1><p class="muted">${city.stops.length} ${city.stops.length === 1 ? 'stop' : 'stops'}</p></header>
    ${city.stops.map((s) => entryHTML(ctx, s)).join('')}</div>`;
  stage.focus(new Set(city.stops.map((s) => s.slug)));
  drawTrip([]);
  crumb(city.city);
  stage.go({ stops: city.stops, padding: 60, maxZoom: 14 });
  return city.city;
}
