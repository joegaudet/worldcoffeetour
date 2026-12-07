import Route from '@ember/routing/route';
import { service } from '@ember/service';
import type VeneerService from '@veneer-ts/ember/services/veneer';
import type { CityGroup, Pin, StopCard } from 'worldcoffeetour/types';

export interface HomeModel {
  latest: StopCard | null;
  total: number;
  cities: CityGroup[];
  pins: Pin[];
}

/** The home page. The server loads the stops (server/app.ts) and gives them as props. */
export default class IndexRoute extends Route {
  @service declare veneer: VeneerService;

  model(): HomeModel {
    return {
      latest: this.veneer.take<StopCard | null>('latest') ?? null,
      total: this.veneer.take<number>('total') ?? 0,
      cities: this.veneer.take<CityGroup[]>('cities') ?? [],
      pins: this.veneer.take<Pin[]>('pins') ?? [],
    };
  }
}
