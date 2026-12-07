// Search with Scribe: the in-browser provider (@scribe-ts/local, MiniSearch engine) over the stops.
// In the app the same queries go to @scribe-ts/postgres on Neon (the posts.search tsvector).
import { defineScribe } from '@scribe-ts/core';
import { local } from '@scribe-ts/local';

const DRINKS = ['pour over', 'espresso', 'americano', 'flat white', 'cold brew', 'tonic', 'latte', 'cortado', 'french press', 'affogato', 'single origin', 'roast'];

export function createSearch(tour) {
  const docs = tour.stops.map((s) => ({
    id: s.slug,
    title: s.title,
    city: s.city,
    country: s.country,
    continent: s.continent,
    caption: s.caption.replace(/#\w+/g, ' '),
    rating: s.rating ?? '',
  }));
  const scribe = defineScribe({
    tour: local({
      engine: 'minisearch',
      indexes: {
        stops: { schema: { searchable: ['title', 'city', 'country', 'caption'], facets: ['continent', 'rating'] }, docs },
      },
    }),
  });

  return {
    /** Suggestions for the typed text: hits with highlights, and continent counts. */
    async suggest(q, { perPage = 8, continent } = {}) {
      return scribe.tour.search('stops', {
        q,
        perPage,
        facets: ['continent'],
        highlight: ['title', 'city', 'caption'],
        filter: continent ? { field: 'continent', op: 'eq', value: continent } : undefined,
      });
    },
    /**
     * Stops like this one. Scribe matches all the words of a query, so this sends short queries
     * in one multiSearch: each drink that the caption names, the city and the country. A stop
     * that more queries find ranks higher; a drink counts double.
     */
    async related(stop, perPage = 4) {
      const drinks = DRINKS.filter((d) => stop.caption.toLowerCase().includes(d));
      const queries = [...drinks.map((q) => [q, 2]), [stop.city, 1], [stop.country, 1]];
      const results = await scribe.tour.multiSearch(queries.map(([q]) => ({ index: 'stops', query: { q, perPage: 12, highlight: false } })));
      const score = new Map();
      results.forEach((r, i) => {
        for (const h of r.hits) if (h.id !== stop.slug) score.set(h.id, (score.get(h.id) ?? 0) + queries[i][1]);
      });
      return [...score].sort((a, b) => b[1] - a[1]).slice(0, perPage).map(([id]) => ({ id }));
    },
  };
}

/** Highlight parts as HTML, with <mark> on the matches. */
export function marked(parts, esc) {
  return parts ? parts.map((p) => (p.match ? `<mark>${esc(p.text)}</mark>` : esc(p.text))).join('') : '';
}
