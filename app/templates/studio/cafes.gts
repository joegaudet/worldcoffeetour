import { pageTitle } from 'ember-page-title';
import type { TOC } from '@ember/component/template-only';
import type StudioCafesRoute from 'worldcoffeetour/routes/studio/cafes';

const Cafes: TOC<{
  Args: { model: Awaited<ReturnType<StudioCafesRoute['model']>> };
}> = <template>
  {{pageTitle "Cafes · Studio"}}
  <@model.ui.CafesPage @cafes={{@model.cafes}} />
</template>;

export default Cafes;
