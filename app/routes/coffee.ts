import Route from '@ember/routing/route';
import { service } from '@ember/service';
import type TourService from 'worldcoffeetour/services/tour';
import type { Stop } from 'worldcoffeetour/utils/tour';

/** One stop, at the old URL /coffee/<slug>/. Null gives the not-found sheet (the server sends 404). */
export default class CoffeeRoute extends Route<Stop | null> {
  @service declare tour: TourService;

  model({ slug }: { slug: string }) {
    return this.tour.tour.bySlug.get(slug) ?? null;
  }
}
