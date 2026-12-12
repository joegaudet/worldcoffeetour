import Controller from '@ember/controller';
import { service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import type StudioCaptureService from 'worldcoffeetour/services/studio-capture';

/** The capture page: it knows when the capture closes, so its surface goes out first. */
export default class StudioCaptureController extends Controller {
  @service('studio-capture') declare capture: StudioCaptureService;
  /** `tell` opens the capture at Talk: the Interview of a post (studio/post-page.gts). */
  queryParams = ['step'];
  @tracked step = '';
}
