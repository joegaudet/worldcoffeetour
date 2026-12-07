// Variation 3 · Globe. The tour from the first stop to the latest, one stop at a time, on a globe.
// Each scroll step turns the globe to the next cafe; a "now" card and a timeline of years show
// where you are (?at=<slug> keeps the place); the bottom bar shows the region and the year.
// J and K step too. A stop opens in a sheet; the
// globe dives to street level behind it. Trips and cities play only their own stops.
import { createStage } from './map.js';
import { esc, stamp } from './data.js';
import { ratingHTML, stopDetailHTML, bindStopDetail, missing, setFor } from './shell.js';

const mobile = matchMedia('(width <= 768px)');
let stage;
let observer;
let steps = [];
let played = null;

export default {
  id: 'v3',
  name: 'Globe',

  async setup(ctx) {
    document.body.insertAdjacentHTML(
      'afterbegin',
      `<div class="v3-stage" id="stage" aria-hidden="true"></div>
       <a class="v3-now" id="now" href="#" hidden><span class="v3-now-photo"></span><span class="v3-now-text"><span class="kicker"></span><b></b><span class="mono muted"></span></span></a>`,
    );
    document.getElementById('stage').classList.add('globe-space');
    stage = createStage(document.getElementById('stage'), { tour: ctx.tour, router: ctx.router, interactive: false });
    await stage.whenReady;
    addEventListener('keydown', (e) => {
      if (e.target.closest('input, textarea') || document.body.dataset.route === 'stop' || !['j', 'k'].includes(e.key)) return;
      step(e.key === 'j' ? 1 : -1);
    });
  },

  async render(route, ctx) {
    const { tour } = ctx;
    if (route.name === 'stop') return sheet(ctx, tour.bySlug.get(route.param));
    document.body.classList.remove('v3-has-sheet');
    if (route.name === 'home') return play(ctx, null);
    const set = setFor(ctx, route);
    return set ? play(ctx, set) : missing(ctx);
  },

  /** A mark on the timeline: its step, in the whole tour when the set in view does not have it. */
  onTimeline(stop, ctx) {
    const i = steps.indexOf(stop);
    if (i < 0) return ctx.router.go(`${ctx.router.href('home')}?at=${encodeURIComponent(stop.slug)}`);
    scrollToStep(i);
  },

  onPage() {
    observer?.disconnect();
    document.body.classList.add('v3-quiet');
  },
};

/** Plays the stops of the set (all, a trip or a city) as scroll steps. */
function play(ctx, set) {
  const { tour, main, router } = ctx;
  document.body.classList.remove('v3-quiet');
  const key = set ? `${set.kind}:${set.id}` : 'all';
  const at = new URL(location.href).searchParams.get('at');
  if (played !== key || !main.querySelector('.v3-steps')) {
    played = key;
    steps = [...(set?.stops ?? tour.stops)].sort((a, b) => a.visited.localeCompare(b.visited));
    const title = set ? esc(set.title) : `Around the world in ${tour.stops.length} cups`;
    main.innerHTML = `<div class="v3-steps">
      <section class="v3-step v3-intro" data-i="-1"><span class="kicker">${set ? esc(set.kicker) : 'Since 2015'}</span><h1 class="display">${title}</h1>
        <p class="muted">${steps.length} ${steps.length === 1 ? 'stop' : 'stops'}, from the first to the latest. Scroll, or press <kbd>J</kbd> and <kbd>K</kbd>.</p>
        ${set ? `<a class="btn small" href="${router.href('home')}">← The whole tour</a>` : ''}</section>
      ${steps.map((s, i) => `<section class="v3-step" data-i="${i}" aria-label="${esc(s.title)}, ${esc(s.city)}"></section>`).join('')}
    </div>`;
    watch(ctx);
  }
  const i = at ? steps.findIndex((s) => s.slug === at) : -1;
  if (i >= 0) {
    requestAnimationFrame(() => main.querySelector(`.v3-step[data-i="${i}"]`)?.scrollIntoView({ block: 'center' }));
    return { title: steps[i].title, keepScroll: true, focus: document.getElementById('now') };
  }
  return set ? set.title : 'Around the world';
}

function watch(ctx) {
  observer?.disconnect();
  observer = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) show(ctx, Number(e.target.dataset.i));
  }, { rootMargin: '-50% 0px -49% 0px' });
  for (const el of ctx.main.querySelectorAll('.v3-step')) observer.observe(el);
}

let current = -1;
function show(ctx, i) {
  current = i;
  const now = document.getElementById('now');
  ctx.dock.mark(steps[i]?.slug ?? null);
  if (i < 0) {
    now.hidden = true;
    stage.focus(new Set(steps.map((s) => s.slug)));
    stage.highlight(null);
    stage.go({ center: [-60, 25], zoom: mobile.matches ? 0.6 : 1.4, duration: 2000 });
    ctx.dock.place(null, null);
    return;
  }
  const s = steps[i];
  now.hidden = false;
  now.href = ctx.router.href('stop', s.slug);
  now.querySelector('.v3-now-photo').innerHTML = s.photos[0] ? `<img src="${esc(s.photos[0])}" alt="">` : '';
  now.querySelector('.kicker').textContent = `${i + 1} of ${steps.length} · ${stamp(s.visited)}`;
  now.querySelector('b').textContent = s.title;
  now.querySelector('.mono').innerHTML = `${esc(s.city)}, ${esc(s.country)} ${ratingHTML(s.rating)}`;
  stage.highlight(s.slug);
  ctx.dock.place(ctx.tour.cities.find((c) => c.id === s.cityId).regionId, s.cityId);
  // Far jumps go out to the globe first; near ones stay close.
  const prev = steps[i - 1];
  const far = !prev || Math.hypot(prev.lng - s.lng, prev.lat - s.lat) > 8;
  const offset = mobile.matches ? { top: 0, bottom: innerHeight * 0.35, left: 0, right: 0 } : { top: 0, bottom: 0, left: Math.min(innerWidth * 0.3, 420), right: 0 };
  stage.go({ center: [s.lng, s.lat], zoom: far ? 4.5 : 11, pitch: far ? 0 : 35, padding: offset, duration: far ? 2600 : 1400 });
  history.replaceState(history.state, '', `${location.pathname}?at=${encodeURIComponent(s.slug)}`);
}

function step(delta) {
  scrollToStep(Math.max(-1, Math.min(steps.length - 1, current + delta)));
}

function scrollToStep(i) {
  document.querySelector(`.v3-step[data-i="${i}"]`)?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}

/** A stop: the globe dives to street level and a sheet holds the stop. */
function sheet(ctx, s) {
  if (!s) return missing(ctx);
  const { router } = ctx;
  let el = document.getElementById('v3-sheet');
  if (!el) {
    document.body.insertAdjacentHTML('beforeend', '<div class="v3-sheet" id="v3-sheet" role="dialog" aria-modal="false" aria-labelledby="v3-title"></div>');
    el = document.getElementById('v3-sheet');
  }
  const back = `${router.href('home')}?at=${encodeURIComponent(s.slug)}`;
  el.innerHTML = `<div class="page">
    <a class="btn small" href="${back}">← Back to the globe</a>
    <div class="v3-photos" style="view-transition-name: stop-${esc(s.slug.replace(/[^a-z0-9-]/gi, ''))}">${s.photos.slice(0, 6).map((p) => `<img src="${esc(p)}" alt="" loading="lazy">`).join('')}</div>
    <span class="kicker">${esc(s.city)}, ${esc(s.country)} · ${stamp(s.visited)}</span>
    <h1 class="display" id="v3-title">${esc(s.title)}</h1>
    <p>${ratingHTML(s.rating)}</p>
    ${stopDetailHTML(ctx, s).replace(/<section class="gallery"[\s\S]*?<\/section>/, '')}
  </div>`;
  el.scrollTop = 0;
  document.body.classList.add('v3-has-sheet');
  document.getElementById('now').hidden = true;
  stage.highlight(s.slug);
  const offset = mobile.matches ? { top: 40, bottom: innerHeight * 0.72, left: 0, right: 0 } : { top: 0, bottom: 0, left: 0, right: Math.min(innerWidth * 0.55, 760) };
  stage.go({ center: [s.lng, s.lat], zoom: 16, pitch: 60, bearing: 30, padding: offset, duration: 2400 });
  bindStopDetail({ ...ctx, main: el }, s);
  return { title: s.title, keepScroll: true, focus: el.querySelector('h1') };
}
