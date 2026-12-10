import Controller from '@ember/controller';
import { service } from '@ember/service';
import type StudioCrumbsService from 'worldcoffeetour/services/studio-crumbs';

/** The page of one cafe: it knows if the list and one cafe show side by side. */
export default class StudioCafeController extends Controller {
  @service('studio-crumbs') declare crumbs: StudioCrumbsService;
}
