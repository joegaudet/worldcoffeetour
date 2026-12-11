import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import type Owner from '@ember/owner';
import { service } from '@ember/service';
import CafesPage from './cafes-page';
import { api } from '../app/utils/api';
import type Store from '../app/services/store';
import type StudioListsService from '../app/services/studio-lists';
import type { CafeSummary } from '../server/posts-store';

const CAFES = '/studio/api/cafes?limit=1000';

interface Signature {
  Args: {
    /** The cafe that shows beside the list. */
    selected: string;
  };
}

/**
 * The cafes list beside one cafe, on the open iPhone Duo. It reads the list that the Cafes page
 * showed last, so it shows at once.
 */
export default class CafesPane extends Component<Signature> {
  @service declare store: Store;
  @service('studio-lists') declare lists: StudioListsService;
  @tracked live: { value: CafeSummary[] } = { value: [] };

  constructor(owner: Owner, args: Signature['Args']) {
    super(owner, args);
    void this.lists
      .read(CAFES, async () => {
        const { status, data } = await api<{ cafes: CafeSummary[] }>(
          this.store,
          CAFES,
        );
        return status === 200 && data?.cafes ? data.cafes : undefined;
      })
      .then((live) => {
        if (live) this.live = live;
      });
  }

  <template>
    <CafesPage
      @cafes={{this.live.value}}
      @selected={{@selected}}
      @layout="groups"
    />
  </template>
}
