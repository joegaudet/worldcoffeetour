// Formatters of the reader pages. They run on the server and in the browser.
const MONTHS = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
];

/** `2024-01-16` → `JAN 16 2024`. */
export function stampDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${MONTHS[Number(month) - 1]} ${Number(day)} ${year}`;
}

/** Joins the parts of a place that exist, with commas. */
export function place(...parts: (string | null | undefined)[]): string {
  return parts.filter(Boolean).join(', ');
}

/** `-33.44, -70.63` → `33.44°S 70.63°W`. */
export function coords(lat: number | null, lng: number | null): string {
  if (lat == null || lng == null) return '';
  const ns = `${Math.abs(lat).toFixed(2)}°${lat < 0 ? 'S' : 'N'}`;
  const ew = `${Math.abs(lng).toFixed(2)}°${lng < 0 ? 'W' : 'E'}`;
  return `${ns} ${ew}`;
}

export const upper = (s: string | null | undefined) => (s ?? '').toUpperCase();
export const join = (...parts: (string | null | undefined)[]) =>
  parts.filter(Boolean).join(' · ');

/**
 * The stacked layout: phones and tablets held upright. The globe is above the deck and the stop
 * sheet comes up from the bottom. A screen on its side uses the side layout, with the compact
 * rules for short screens. It must match the main media query in app.css.
 */
export const STACKED = '(orientation: portrait) and (width <= 1100px)';
