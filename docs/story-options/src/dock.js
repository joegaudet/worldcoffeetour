// The bottom bar of the globe: two modes. Regions: the continents, then the cities of the one in
// view (links to /region/<id> and /city/<id>). Timeline: one mark for each stop, by year; the
// variation decides what a mark does (`onTimeline`) and marks the stop in view (`mark`).
import { esc, stamp } from './data.js';

const MODE_KEY = 'wct-dock-mode';

export function createDock(ctx) {
  const { tour, router } = ctx;
  const ordered = [...tour.stops].sort((a, b) => a.visited.localeCompare(b.visited));
  const el = document.createElement('nav');
  el.className = 'dock';
  el.setAttribute('aria-label', 'Browse the tour');
  el.innerHTML = `
    <div class="dock-modes" role="group" aria-label="Browse by">
      <button type="button" data-mode="regions">Regions</button>
      <button type="button" data-mode="timeline">Timeline</button>
    </div>
    <div class="dock-strip dock-regions" data-strip="regions"></div>
    <div class="dock-strip dock-timeline" data-strip="timeline">${timelineHTML(ordered)}</div>`;
  document.body.append(el);
  const regions = el.querySelector('.dock-regions');
  const timeline = el.querySelector('.dock-timeline');
  let regionId = null;
  let cityId = null;

  const setMode = (mode) => {
    localStorage.setItem(MODE_KEY, mode);
    for (const b of el.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
    for (const s of el.querySelectorAll('[data-strip]')) s.hidden = s.dataset.strip !== mode;
    if (mode === 'timeline') timeline.querySelector('[aria-current]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  };
  el.querySelector('.dock-modes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mode]');
    if (b) setMode(b.dataset.mode);
  });
  timeline.addEventListener('click', (e) => {
    const b = e.target.closest('[data-slug]');
    if (b) ctx.variant.onTimeline?.(tour.bySlug.get(b.dataset.slug), ctx);
  });

  function drawRegions() {
    const region = tour.regions.find((r) => r.id === regionId);
    const link = (href, label, count, current) =>
      `<a class="dock-chip" href="${href}"${current ? ' aria-current="true"' : ''}>${esc(label)} <span>${count}</span></a>`;
    regions.innerHTML = region
      ? `<a class="dock-chip dock-back" href="${router.href('home')}" aria-label="All regions">←</a>` +
        link(router.href('region', region.id), region.name, region.stops.length, !cityId) +
        region.cities.map((c) => link(router.href('city', c.id), c.city, c.stops.length, c.id === cityId)).join('')
      : link(router.href('home'), 'Everywhere', tour.stops.length, true) +
        tour.regions.map((r) => link(router.href('region', r.id), r.name, r.stops.length, false)).join('');
  }

  setMode(localStorage.getItem(MODE_KEY) ?? 'regions');
  drawRegions();

  return {
    /** The place in view: a region id, and a city id or null. Redraws the Regions strip. */
    place(region, city = null) {
      if (region === regionId && city === cityId) return;
      regionId = region;
      cityId = city;
      drawRegions();
    },
    /** Marks the stop in view on the timeline. */
    mark(slug) {
      for (const b of timeline.querySelectorAll('[data-slug]')) b.toggleAttribute('aria-current', b.dataset.slug === slug);
      if (!timeline.hidden) timeline.querySelector('[aria-current]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    },
    /** Marks the stops of a set (a trip, a region) on the timeline; null clears. */
    span(slugs) {
      for (const b of timeline.querySelectorAll('[data-slug]')) b.classList.toggle('in-set', Boolean(slugs?.has(b.dataset.slug)));
      timeline.classList.toggle('has-set', Boolean(slugs));
    },
  };
}

function timelineHTML(ordered) {
  let year = '';
  return ordered
    .map((s) => {
      const y = s.visited.slice(0, 4);
      const tick = y !== year ? `<span class="dock-year" aria-hidden="true">${(year = y)}</span>` : '';
      return `${tick}<button type="button" class="dock-tick" data-slug="${esc(s.slug)}" title="${esc(s.title)} · ${esc(s.city)} · ${stamp(s.visited)}"><span class="sr-only">${esc(s.title)}, ${esc(s.city)}, ${stamp(s.visited)}</span></button>`;
    })
    .join('');
}
