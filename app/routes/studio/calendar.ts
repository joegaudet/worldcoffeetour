import Route from '@ember/routing/route';
import { service } from '@ember/service';
import type Store from 'worldcoffeetour/services/store';
import type StudioListsService from 'worldcoffeetour/services/studio-lists';
import { api } from 'worldcoffeetour/utils/api';
import type { CalendarEntry } from '../../../server/posts-store';

const pad = (n: number) => String(n).padStart(2, '0');
/** Today in the time zone of the browser: YYYY-MM-DD. */
const todayOf = (d = new Date()) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The calendar of the posts (studio/calendar-page.gts, server/studio-api.ts). */
export default class StudioCalendarRoute extends Route {
  @service declare store: Store;
  @service declare studioLists: StudioListsService;

  queryParams = { month: { refreshModel: true } };

  async model({ month }: { month?: string }) {
    const today = todayOf();
    const shown = /^\d{4}-\d{2}$/.test(month ?? '')
      ? month!
      : today.slice(0, 7);
    const [y, m] = shown.split('-').map(Number) as [number, number];
    const last = new Date(y, m, 0).getDate();
    const url = `/studio/api/calendar?from=${shown}-01&to=${shown}-${pad(last)}`;
    // A list that showed before shows at once, and takes the new data when it comes.
    const live = await this.studioLists.read(url, async () => {
      const { status, data } = await api<{ entries: CalendarEntry[] }>(
        this.store,
        url,
      );
      return status === 200 && data?.entries ? data.entries : undefined;
    });
    // The session ended (the API answers with the sign-in page): sign in again.
    if (!live) {
      location.assign(
        `/studio/login?next=${encodeURIComponent(location.pathname + location.search)}`,
      );
      return new Promise<never>(() => {});
    }
    return {
      month: shown,
      today,
      get entries() {
        return live.value;
      },
      ui: this.modelFor('studio') as typeof import('../../../studio/index'),
    };
  }
}
