// The command palette (⌘K, Ctrl+K or /). It copies the sections and keys of the Scribe palette
// (@scribe-ts/palette): Suggestions from Scribe search, Places, Go to, Actions, Recent.
// In the Ember app the Scribe palette component takes its place.
import { esc } from './data.js';
import { marked } from './search.js';

const RECENT_KEY = 'wct-recent';
const recent = () => JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
export function remember(slug) {
  localStorage.setItem(RECENT_KEY, JSON.stringify([slug, ...recent().filter((s) => s !== slug)].slice(0, 5)));
}

export function createPalette({ tour, search, router, actions }) {
  const root = document.createElement('div');
  root.className = 'pal-root';
  root.hidden = true;
  root.innerHTML = `
    <div class="pal-backdrop" data-close></div>
    <div class="pal" role="dialog" aria-modal="true" aria-label="Search and commands">
      <p class="pal-step" hidden></p>
      <div class="pal-search">
        <span aria-hidden="true">⌕</span>
        <input class="pal-input" role="combobox" aria-expanded="true" aria-controls="pal-list" aria-autocomplete="list"
          placeholder="Search cafes, cities, notes…" autocomplete="off" spellcheck="false" enterkeyhint="go">
        <button class="pal-close" type="button" data-close aria-label="Close">esc</button>
      </div>
      <div class="pal-facets" role="group" aria-label="Filter by continent"></div>
      <div class="pal-body">
        <div class="pal-list" id="pal-list" role="listbox" aria-label="Results"></div>
        <aside class="pal-preview" aria-hidden="true"></aside>
      </div>
      <p class="pal-keys"><kbd>↑</kbd><kbd>↓</kbd> move <kbd>↵</kbd> open <kbd>esc</kbd> close <span class="pal-by">Search by Scribe</span></p>
    </div>`;
  document.body.append(root);
  const input = root.querySelector('.pal-input');
  const list = root.querySelector('.pal-list');
  const facets = root.querySelector('.pal-facets');
  const preview = root.querySelector('.pal-preview');
  let palette;
  let items = [];
  let active = 0;
  let continent = null;
  let seq = 0;
  let opener = null;
  let steps = null; // { command, index, values }
  const stepLine = root.querySelector('.pal-step');

  const stopItem = (s, hit) => ({
    id: `stop-${s.slug}`,
    section: hit ? 'Suggestions' : 'Recent',
    html: `<span class="pal-title">${hit?.highlights.title ? marked(hit.highlights.title, esc) : esc(s.title)}</span>
      <span class="pal-sub">${esc(s.city)}, ${esc(s.country)}${s.rating ? ` · ${esc(s.rating)} cups` : ''}</span>
      ${hit?.highlights.caption?.some((p) => p.match) ? `<span class="pal-snip">${snippet(hit.highlights.caption)}</span>` : ''}`,
    stop: s,
    run: () => router.go(router.href('stop', s.slug)),
  });
  const placeItems = (q) =>
    [
      ...tour.trips.map((t) => ({ label: `${t.name}`, sub: `Trip · ${t.when} · ${t.stops.length} stops`, href: router.href('trip', t.id) })),
      ...tour.cities.map((c) => ({ label: c.city, sub: `${c.country} · ${c.stops.length} stops`, href: router.href('city', c.id) })),
    ]
      .filter((p) => !q || `${p.label} ${p.sub}`.toLowerCase().includes(q.toLowerCase()))
      .slice(0, q ? 4 : 5)
      .map((p) => ({ id: `place-${p.href}`, section: 'Places', html: `<span class="pal-title">${esc(p.label)}</span><span class="pal-sub">${esc(p.sub)}</span>`, run: () => router.go(p.href) }));
  const actionItems = (q) =>
    actions()
      .filter((a) => !q || a.label.toLowerCase().includes(q.toLowerCase()))
      .map((a) => ({
        id: `act-${a.label}`,
        section: 'Actions',
        html: `<span class="pal-title">${esc(a.label)}</span>${a.key ? `<kbd>${esc(a.key)}</kbd>` : ''}`,
        run: a.steps ? null : a.run,
        command: a.steps ? a : null,
      }));

  function startSteps(command) {
    steps = { command, index: 0, values: [] };
    showStep();
  }
  function showStep() {
    const step = steps.command.steps[steps.index];
    stepLine.hidden = false;
    stepLine.textContent = `${steps.command.label} · step ${steps.index + 1} of ${steps.command.steps.length}`;
    input.value = '';
    input.placeholder = step.prompt;
    refresh();
    input.focus();
  }
  function stepItems(q) {
    const step = steps.command.steps[steps.index];
    const options = (step.options?.(q) ?? []).map((o) => ({ id: `opt-${o}`, section: 'Choose', html: `<span class="pal-title">${esc(o)}</span>`, value: o }));
    const typed = q || step.optional ? [{ id: 'typed', section: 'Use', html: `<span class="pal-title">${q ? `Use “${esc(q)}”` : 'Skip'}</span>`, value: q }] : [];
    return [...typed, ...options];
  }
  function advance(value) {
    steps.values.push(value);
    steps.index += 1;
    if (steps.index < steps.command.steps.length) return showStep();
    const { command, values } = steps;
    endSteps();
    close();
    command.run(values);
  }
  function endSteps() {
    steps = null;
    stepLine.hidden = true;
    input.placeholder = 'Search cafes, cities, notes…';
  }

  async function refresh() {
    const q = input.value.trim();
    const mine = ++seq;
    let next = [];
    if (steps) {
      facets.innerHTML = '';
      items = stepItems(q);
      active = 0;
      return draw(q);
    }
    if (q) {
      const res = await search.suggest(q, { continent });
      if (mine !== seq) return; // A newer keystroke won.
      next = res.hits.map((h) => stopItem(tour.bySlug.get(h.id), h));
      facets.innerHTML = (res.facets.continent ?? [])
        .map((f) => `<button type="button" class="pal-chip" aria-pressed="${f.value === continent}" data-continent="${esc(f.value)}">${esc(f.value)} <span>${f.count}</span></button>`)
        .join('');
    } else {
      facets.innerHTML = '';
      next = recent().map((slug) => tour.bySlug.get(slug)).filter(Boolean).map((s) => stopItem(s));
    }
    // A command whose name has a word that starts with the text ranks first, as in the Scribe palette.
    const acts = actionItems(q);
    const strong = q && acts.some((a) => new RegExp(`\\b${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(a.html));
    items = strong ? [...acts, ...next, ...placeItems(q)] : [...next, ...placeItems(q), ...acts];
    active = 0;
    draw(q);
  }

  function draw(q) {
    let section = null;
    list.innerHTML = items.length
      ? items
          .map((it, i) => {
            const head = it.section !== section ? `<p class="pal-section" role="presentation">${(section = it.section)}</p>` : '';
            return `${head}<div class="pal-item" role="option" id="pal-${i}" data-i="${i}" aria-selected="${i === active}">${it.html}</div>`;
          })
          .join('')
      : `<p class="pal-empty">${steps ? 'Type an answer, then press ↵.' : `No stops match “${esc(q)}”. Try a city, a country or a drink.`}</p>`;
    mark();
  }

  function mark() {
    for (const el of list.querySelectorAll('.pal-item')) el.setAttribute('aria-selected', String(Number(el.dataset.i) === active));
    const el = list.querySelector(`#pal-${active}`);
    el?.scrollIntoView({ block: 'nearest' });
    input.setAttribute('aria-activedescendant', el ? el.id : '');
    const s = items[active]?.stop;
    preview.innerHTML = s
      ? `${s.photos[0] ? `<img src="${esc(s.photos[0])}" alt="">` : ''}<b>${esc(s.title)}</b><span class="mono">${esc(s.city)} · ${esc(s.visited)}</span><p>${esc(s.caption.slice(0, 180))}${s.caption.length > 180 ? '…' : ''}</p>`
      : '';
  }

  function open(prefill = '') {
    opener = document.activeElement;
    root.hidden = false;
    document.documentElement.classList.add('pal-open');
    input.value = prefill;
    continent = null;
    if (steps) endSteps();
    refresh();
    input.focus();
  }
  function close() {
    root.hidden = true;
    document.documentElement.classList.remove('pal-open');
    opener?.focus?.({ preventScroll: true });
  }
  function run(i) {
    const it = items[i];
    if (!it) return;
    if (steps) return advance(it.value);
    if (it.command) return startSteps(it.command);
    close();
    it.run();
  }
  palette = { open, close, start: (label) => {
    const command = actions().find((a) => a.label === label);
    open();
    if (command?.steps) startSteps(command);
  } };

  let timer;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(refresh, 60);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % Math.max(items.length, 1);
      mark();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(active);
    }
  });
  list.addEventListener('pointermove', (e) => {
    const el = e.target.closest('.pal-item');
    if (el && Number(el.dataset.i) !== active) {
      active = Number(el.dataset.i);
      mark();
    }
  });
  list.addEventListener('click', (e) => {
    const el = e.target.closest('.pal-item');
    if (el) run(Number(el.dataset.i));
  });
  facets.addEventListener('click', (e) => {
    const chip = e.target.closest('.pal-chip');
    if (!chip) return;
    continent = continent === chip.dataset.continent ? null : chip.dataset.continent;
    refresh();
    input.focus();
  });
  root.addEventListener('click', (e) => e.target.closest('[data-close]') && close());
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && steps) {
      e.stopPropagation();
      endSteps();
      refresh();
    } else if (e.key === 'Escape') close();
    if (e.key === 'Tab') trapFocus(e, root.querySelector('.pal'));
  });
  addEventListener('keydown', (e) => {
    const typing = e.target.closest?.('input, textarea, [contenteditable]');
    if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
      e.preventDefault();
      root.hidden ? open() : close();
    }
  });

  return palette;
}

function snippet(parts) {
  const i = parts.findIndex((p) => p.match);
  const before = parts.slice(0, i).map((p) => p.text).join('');
  const lead = before.length > 40 ? `…${before.slice(-40)}` : before;
  const after = parts.slice(i + 1).map((p) => p.text).join('');
  return `${esc(lead)}<mark>${esc(parts[i].text)}</mark>${esc(after.slice(0, 60))}${after.length > 60 ? '…' : ''}`;
}

function trapFocus(e, box) {
  const els = [...box.querySelectorAll('input, button:not([hidden])')];
  const first = els[0];
  const last = els.at(-1);
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}
