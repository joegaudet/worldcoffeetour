import type { TOC } from '@ember/component/template-only';
import type { Rating } from 'worldcoffeetour/types';

/** The rating as a five-cell crema meter. 5+ glows. */
const Crema: TOC<{ Args: { rating: Rating } }> = <template>
  <span class="crema" data-r={{@rating}} aria-hidden="true"><i></i><i></i><i
    ></i><i></i><i></i></span><span class="sr-only">{{@rating}} of 5 cups</span>
</template>;

export default Crema;
