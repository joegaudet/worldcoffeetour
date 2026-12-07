// The tour data of the prototypes: stops, cities and trips (trips come from the visit dates).
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const stamp = (iso) => {
  const [y, m, d] = iso.split('-');
  return `${MONTHS[m - 1].toUpperCase()} ${Number(d)} ${y}`;
};
export const monthYear = (iso) => `${MONTHS[iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;
export const slugify = (s) =>
  s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Days between two ISO dates. */
const days = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;

export async function loadTour(base) {
  const stops = await (await fetch(`${base}stops.json`)).json();
  for (const s of stops) s.id = s.slug;

  const cities = groupCities(stops);
  const trips = groupTrips(stops);
  const regions = groupRegions(cities);
  return { stops, bySlug: new Map(stops.map((s) => [s.slug, s])), cities, trips, regions };
}

/** Cities: the city with the latest stop first, stops newest first. */
function groupCities(stops) {
  const cities = new Map();
  for (const s of stops) {
    const id = slugify(`${s.city}-${s.country}`);
    if (!cities.has(id)) cities.set(id, { id, city: s.city, country: s.country, continent: s.continent, stops: [] });
    cities.get(id).stops.push(s);
    s.cityId = id;
  }
  return [...cities.values()];
}

/** Regions (continents), with their cities; the region with the most stops first. */
function groupRegions(cities) {
  const regions = new Map();
  for (const c of cities) {
    const id = slugify(c.continent);
    if (!regions.has(id)) regions.set(id, { id, name: c.continent, cities: [], stops: [] });
    regions.get(id).cities.push(c);
    regions.get(id).stops.push(...c.stops);
    c.regionId = id;
  }
  return [...regions.values()].sort((a, b) => b.stops.length - a.stops.length);
}

/** Trips: stops in visit order, split on long gaps (see below). Newest trip first. */
function groupTrips(stops) {
  const ordered = [...stops].sort((a, b) => a.visited.localeCompare(b.visited));
  const trips = [];
  for (const s of ordered) {
    const last = trips.at(-1);
    const prev = last?.stops.at(-1);
    // Same trip: the same country, within 12 days.
    if (prev && prev.country === s.country && days(prev.visited, s.visited) <= 12) last.stops.push(s);
    else trips.push({ stops: [s] });
  }
  for (const t of trips) nameTrip(t);
  return trips.reverse();
}

function nameTrip(t) {
  const countries = [...new Set(t.stops.map((s) => s.country))];
  t.places = [...new Set(t.stops.map((s) => s.city))];
  // The main city when it has more than half of the stops, else the country.
  const counts = t.places.map((p) => [p, t.stops.filter((s) => s.city === p).length]).sort((a, b) => b[1] - a[1]);
  t.name = counts[0][1] * 2 > t.stops.length ? counts[0][0] : countries[0];
  t.when = monthYear(t.stops[0].visited);
  t.id = slugify(`${t.name}-${t.stops[0].visited.slice(0, 7)}`);
  for (const s of t.stops) s.tripId = t.id;
}
