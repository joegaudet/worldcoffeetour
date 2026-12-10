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
  {{#if @controller.crumbs.split}}
    {{! The open iPhone Duo: the cafes and this cafe, side by side. }}
    <div class="studio-split">
      <div class="studio-split-list">
        <@model.ui.CafesPane @selected={{@model.cafe.id}} />
      </div>
      <div class="studio-split-detail">
        {{#each (array @model) key="cafe.id" as |m|}}
          <m.ui.CafePage @cafe={{m.cafe}} @onSave={{m.save}} @pane={{true}} />
        {{/each}}
      </div>
    </div>
  {{else}}
    {{! The key makes a new page for each cafe, so its form and map start again. }}
    {{#each (array @model) key="cafe.id" as |m|}}
      <m.ui.CafePage @cafe={{m.cafe}} @onSave={{m.save}} />
    {{/each}}
  {{/if}}
</template>;

export default Cafe;
