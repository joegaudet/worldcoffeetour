import Controller from '@ember/controller';
import { tracked } from '@glimmer/tracking';

/** The query param of the calendar: the month that shows (YYYY-MM). */
export default class StudioCalendarController extends Controller {
  queryParams = ['month'];
  @tracked month: string | null = null;

  pickMonth = (month: string) => {
    this.month = month;
  };
}
