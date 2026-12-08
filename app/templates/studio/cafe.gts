import { pageTitle } from 'ember-page-title';
import { array } from '@ember/helper';
import type { TOC } from '@ember/component/template-only';
import type StudioCafeRoute from 'worldcoffeetour/routes/studio/cafe';

const Cafe: TOC<{
  Args: { model: Awaited<ReturnType<StudioCafeRoute['model']>> };
}> = <template>
  {{pageTitle @model.cafe.name " · Studio"}}
  {{! The key makes a new page for each cafe, so its form and map start again. }}
  {{#each (array @model) key="cafe.id" as |m|}}
    <m.ui.CafePage @cafe={{m.cafe}} @onSave={{m.save}} />
  {{/each}}
</template>;

export default Cafe;
