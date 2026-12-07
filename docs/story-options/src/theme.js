// Light and dark themes. The first visit follows the system; the switch remembers the choice.
const KEY = 'wct-theme';
const listeners = new Set();

export function currentTheme() {
  return document.documentElement.dataset.theme;
}

export function initTheme() {
  const saved = localStorage.getItem(KEY);
  apply(saved ?? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'));
  // Follow the system while the visitor has not chosen.
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', (e) => {
    if (!localStorage.getItem(KEY)) apply(e.matches ? 'light' : 'dark');
  });
}

export function toggleTheme() {
  const next = currentTheme() === 'light' ? 'dark' : 'light';
  localStorage.setItem(KEY, next);
  apply(next);
}

/** Calls `fn(theme)` on each change of theme. */
export function onTheme(fn) {
  listeners.add(fn);
}

function apply(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f5efe6' : '#0a0a0a');
  const button = document.getElementById('theme-toggle');
  if (button) {
    button.setAttribute('aria-label', theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode');
    button.dataset.theme = theme;
  }
  for (const fn of listeners) fn(theme);
}
