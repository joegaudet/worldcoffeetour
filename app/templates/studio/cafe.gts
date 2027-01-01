import { pageTitle } from 'ember-page-title';
import { array } from '@ember/helper';
import type { TOC } from '@ember/component/template-only';
import type StudioCafeController from 'worldcoffeetour/controllers/studio/cafe';
import type StudioCafeRoute from 'worldcoffeetour/routes/studio/cafe';

const Cafe: TOC<{
  Args: {
    model: Awaited<ReturnType<StudioCafeRoute['model']>>;
    controller: StudioCafeController;
  };
}> = <template>
  {{pageTitle @model.cafe.name " · Studio"}}
  {{! On the open iPhone Duo the cafes are beside this cafe. The page is in one place for each
      posture: a fold keeps it, and the changes that are not saved. }}
  <div class={{if @controller.crumbs.split "studio-split"}}>
    {{#if @controller.crumbs.split}}
      <div class="studio-split-list">
        <@model.ui.CafesPane @selected={{@model.cafe.id}} />
      </div>
    {{/if}}
    <div class={{if @controller.crumbs.split "studio-split-detail"}}>
      {{! The key makes a new page for each cafe, so its form and map start again. }}
      {{#each (array @model) key="cafe.id" as |m|}}
        <m.ui.CafePage
          @cafe={{m.cafe}}
          @onSave={{m.save}}
          @pane={{@controller.crumbs.split}}
        />
      {{/each}}
    </div>
  </div>
</template>;

export default Cafe;
