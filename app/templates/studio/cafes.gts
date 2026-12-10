import { pageTitle } from 'ember-page-title';
import type { TOC } from '@ember/component/template-only';
import type StudioCafesController from 'worldcoffeetour/controllers/studio/cafes';
import type StudioCafesRoute from 'worldcoffeetour/routes/studio/cafes';

const Cafes: TOC<{
  Args: {
    model: Awaited<ReturnType<StudioCafesRoute['model']>>;
    controller: StudioCafesController;
  };
}> = <template>
  {{pageTitle "Cafes · Studio"}}
  {{#if @controller.crumbs.split}}
    {{! The open iPhone Duo: the list, and the cafe that the user chooses, side by side. }}
    <div class="studio-split">
      <div class="studio-split-list">
        <@model.ui.CafesPage @cafes={{@model.cafes}} @layout="groups" />
      </div>
      <div class="studio-split-detail">
        <p class="studio-split-empty" data-testid="studio-split-empty">Choose a
          cafe to see it here.</p>
      </div>
    </div>
  {{else}}
    <@model.ui.CafesPage @cafes={{@model.cafes}} />
  {{/if}}
</template>;

export default Cafes;
