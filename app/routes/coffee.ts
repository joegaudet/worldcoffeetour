import Route from '@ember/routing/route';
import { service } from '@ember/service';
import type VeneerService from '@veneer-ts/ember/services/veneer';
import type { StopPage } from 'worldcoffeetour/types';

/** One stop. The server loads it, or gives null and the 404 status. */
export default class CoffeeRoute extends Route {
  @service declare veneer: VeneerService;

  model(): StopPage | null {
    return this.veneer.take<StopPage | null>('stop') ?? null;
  }
}
