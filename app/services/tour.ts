import Service, { service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import type Owner from '@ember/owner';
import type VeneerService from '@veneer-ts/ember/services/veneer';
import {
  buildTour,
  type Tour,
  type TourStop,
} from 'worldcoffeetour/utils/tour';

/**
 * The whole tour. The server puts it in the props of each page (server/app.ts); the browser
 * reads it one time from the state script and keeps it, so a route change needs no request.
 */
export default class TourService extends Service {
  @service declare veneer: VeneerService;
  @tracked tour: Tour = buildTour([]);

  constructor(owner: Owner) {
    super(owner);
    const stops = this.veneer.take<TourStop[]>('tour');
    if (stops) this.load(stops);
  }

  load(stops: TourStop[]) {
    this.tour = buildTour(stops);
  }
}

declare module '@ember/service' {
  interface Registry {
    tour: TourService;
  }
}
