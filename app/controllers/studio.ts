import Controller from '@ember/controller';
import { service } from '@ember/service';
import type StudioCountsService from 'worldcoffeetour/services/studio-counts';

/** The studio frame. */
export default class StudioController extends Controller {
  @service declare studioCounts: StudioCountsService;
}
