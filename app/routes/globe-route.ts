import Route from '@ember/routing/route';
import { service } from '@ember/service';
import type TourService from 'worldcoffeetour/services/tour';
import type { GlobeSet } from 'worldcoffeetour/components/globe-steps';

/** A page of the globe: a set of stops to play. `?at=` keeps the place, with no history entry. */
export default class GlobeRoute extends Route<GlobeSet | null> {
  @service declare tour: TourService;
  queryParams = { at: { replace: true } };
}
