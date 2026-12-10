import type { TOC } from '@ember/component/template-only';

/**
 * The page that shows while a studio page waits for its data: grey rows in the place of the
 * list. So a press on a tab changes the page in the tap, and the data fills it when it comes.
 */
const Loading: TOC<object> = <template>
  <div
    class="studio-page studio-skeleton"
    role="status"
    aria-label="The page loads"
    data-testid="studio-loading"
  >
    <span class="studio-skeleton-title"></span>
    <span class="studio-skeleton-bar"></span>
    <span class="studio-skeleton-row"></span>
    <span class="studio-skeleton-row"></span>
    <span class="studio-skeleton-row"></span>
    <span class="studio-skeleton-row"></span>
    <span class="studio-skeleton-row"></span>
  </div>
</template>;

export default Loading;
