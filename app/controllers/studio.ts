import Controller from '@ember/controller';
import { service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import type StudioCountsService from 'worldcoffeetour/services/studio-counts';
import type { StudioUser } from '../../server/users-store';

/** The studio frame. */
export default class StudioController extends Controller {
  @service declare studioCounts: StudioCountsService;
  /** The signed-in user, from the page (server/app.ts). */
  @tracked user: StudioUser | null = null;
}
