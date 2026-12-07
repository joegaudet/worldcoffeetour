// A small History API router: real URLs, Back and Forward, scroll restoration, focus and an
// announcement on each page change, and a view transition where the browser has one.
const ROUTES = [
  ['home', /^$/],
  ['stop', /^coffee\/([^/]+)\/?$/],
  ['city', /^city\/([^/]+)\/?$/],
  ['trip', /^trip\/([^/]+)\/?$/],
  ['region', /^region\/([^/]+)\/?$/],
  ['about', /^about\/?$/],
];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

export function createRouter({ base, render }) {
  history.scrollRestoration = 'manual';
  const live = document.getElementById('route-live');

  const match = (pathname) => {
    const rest = decodeURIComponent(pathname.startsWith(base) ? pathname.slice(base.length) : '');
    for (const [name, re] of ROUTES) {
      const m = re.exec(rest);
      if (m) return { name, param: m[1] ?? null, path: rest };
    }
    return { name: 'missing', param: null, path: rest };
  };

  const href = (name, param) =>
    ({
      home: base,
      stop: `${base}coffee/${encodeURIComponent(param)}/`,
      city: `${base}city/${param}`,
      trip: `${base}trip/${param}`,
      region: `${base}region/${param}`,
      about: `${base}about`,
    })[name];

  async function show(route, { pop = false, scroll = 0 } = {}) {
    // A render gives the title, or { title, focus, keepScroll } when the page keeps its scroll
    // (a panel over the story, a jump to a chapter) or puts the focus somewhere else.
    const run = async () => {
      const result = await render(route, { pop });
      const { title, focus, keepScroll } = typeof result === 'string' ? { title: result } : result;
      document.title = `${title} · World Coffee Tour`;
      if (live) live.textContent = title;
      // Focus the page heading so keyboard and screen reader users start at the new page.
      const h1 = focus ?? document.querySelector('main h1');
      if (h1) {
        h1.tabIndex = -1;
        h1.focus({ preventScroll: true });
      }
      if (!keepScroll) window.scrollTo({ top: pop ? scroll : 0, behavior: 'instant' });
    };
    if (document.startViewTransition && !reduced.matches && !pop) await document.startViewTransition(run).updateCallbackDone;
    else await run();
  }

  function go(url, { replace = false } = {}) {
    history.replaceState({ ...history.state, scroll: scrollY }, '');
    const u = new URL(url, location.href);
    if (replace) history.replaceState({ scroll: 0 }, '', u);
    else history.pushState({ scroll: 0 }, '', u);
    return show(match(u.pathname));
  }

  // A plain left click on a link of this site; a new-tab click keeps the browser default.
  const ownLink = (e) => {
    const a = e.target.closest('a[href]');
    const plain = !e.defaultPrevented && e.button === 0 && !(e.metaKey || e.ctrlKey || e.shiftKey);
    if (!a || !plain || a.target) return null;
    const u = new URL(a.href);
    return u.origin === location.origin && u.pathname.startsWith(base) ? u : null;
  };

  document.addEventListener('click', (e) => {
    const u = ownLink(e);
    if (!u) return;
    e.preventDefault();
    if (u.pathname === location.pathname && u.hash) return document.querySelector(u.hash)?.scrollIntoView();
    go(u.href);
  });
  addEventListener('popstate', (e) => show(match(location.pathname), { pop: true, scroll: e.state?.scroll ?? 0 }));

  return { go, href, current: () => match(location.pathname), start: () => show(match(location.pathname), { pop: true }) };
}
