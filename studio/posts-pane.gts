import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import type Owner from '@ember/owner';
import { service } from '@ember/service';
import type RouterService from '@ember/routing/router-service';
import PostsPage from './posts-page';
import { api } from '../app/utils/api';
import type Store from '../app/services/store';
import type StudioListsService from '../app/services/studio-lists';
import type { StatusFilter, StudioPostList } from './types';

const EMPTY: StudioPostList = {
  posts: [],
  counts: { all: 0, draft: 0, published: 0, archived: 0 },
};
const POSTS = '/studio/api/posts?';

interface Signature {
  Args: {
    /** The post that shows beside the list. */
    selected: string;
  };
}

/**
 * The posts list beside one post, on the open iPhone Duo. It reads the list that the Posts page
 * showed last, so it shows at once. A filter or a search goes to the Posts page.
 */
export default class PostsPane extends Component<Signature> {
  @service declare store: Store;
  @service declare router: RouterService;
  @service('studio-lists') declare lists: StudioListsService;
  @tracked live: { value: StudioPostList } = { value: EMPTY };

  constructor(owner: Owner, args: Signature['Args']) {
    super(owner, args);
    void this.lists
      .read(POSTS, async () => {
        const { status, data } = await api<StudioPostList>(this.store, POSTS);
        return status === 200 && data ? data : undefined;
      })
      .then((live) => {
        if (live) this.live = live;
      });
  }

  pickStatus = (status: StatusFilter) =>
    void this.router.transitionTo('studio.index', { queryParams: { status } });

  search = (q: string) =>
    void this.router.transitionTo('studio.index', { queryParams: { q } });

  <template>
    <PostsPage
      @list={{this.live.value}}
      @status="all"
      @query=""
      @onStatus={{this.pickStatus}}
      @onSearch={{this.search}}
      @selected={{@selected}}
      @layout="cards"
    />
  </template>
}
