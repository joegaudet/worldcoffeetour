import Service, { service } from '@ember/service';
import { defineScribe, type SearchProvider } from '@scribe-ts/core';
import { local } from '@scribe-ts/local';
import type TourService from 'worldcoffeetour/services/tour';
import type { Stop } from 'worldcoffeetour/utils/tour';

const DRINKS = [
  'pour over',
  'espresso',
  'americano',
  'flat white',
  'cold brew',
  'tonic',
  'latte',
  'cortado',
  'french press',
  'affogato',
  'single origin',
  'roast',
];

/**
 * Search with Scribe: the in-browser provider (@scribe-ts/local, MiniSearch) over the tour that
 * is already in the page, so a query needs no request. The palette uses `provider`.
 */
export default class SearchService extends Service {
  @service declare tour: TourService;
  private built: { stops: Stop[]; provider: SearchProvider } | null = null;

  /** The Scribe provider of the tour in the page (made again when the tour changes). */
  provider(): SearchProvider {
    const { stops } = this.tour.tour;
    if (this.built?.stops !== stops) {
      const docs = stops.map((s) => ({
        id: s.slug,
        title: s.title,
        city: s.city,
        country: s.country,
        continent: s.continent,
        caption: s.caption.replace(/#\w+/g, ' '),
      }));
      const scribe = defineScribe({
        tour: local({
          engine: 'minisearch',
          indexes: {
            stops: {
              schema: {
                searchable: ['title', 'city', 'country', 'caption'],
                facets: ['continent'],
              },
              docs,
            },
          },
        }),
      });
      this.built = { stops, provider: scribe.tour };
    }
    return this.built.provider;
  }

  /**
   * Stops like this one. Scribe matches all the words of a query, so this sends short queries in
   * one multiSearch: each drink of the caption, the city and the country. A stop that more
   * queries find ranks higher; a drink counts double.
   */
  async related(stop: Stop, perPage = 4): Promise<Stop[]> {
    const queries: [string, number][] = [
      ...DRINKS.filter((d) => stop.caption.toLowerCase().includes(d)).map(
        (d): [string, number] => [d, 2],
      ),
      [stop.city, 1],
      [stop.country, 1],
    ];
    const results = await this.provider().multiSearch(
      queries.map(([q]) => ({
        index: 'stops',
        query: { q, perPage: 12, highlight: false },
      })),
    );
    const score = new Map<string, number>();
    results.forEach((r, i) => {
      for (const h of r.hits)
        if (h.id !== stop.slug)
          score.set(h.id, (score.get(h.id) ?? 0) + queries[i]![1]);
    });
    return [...score]
      .sort((a, b) => b[1] - a[1])
      .slice(0, perPage)
      .map(([id]) => this.tour.tour.bySlug.get(id))
      .filter((s): s is Stop => Boolean(s));
  }
}

declare module '@ember/service' {
  interface Registry {
    search: SearchService;
  }
}
