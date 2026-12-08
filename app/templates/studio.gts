import type { TOC } from '@ember/component/template-only';

const Studio: TOC<{ Args: { model: typeof import('../../studio/index') } }> =
  <template>
    <@model.StudioShell>{{outlet}}</@model.StudioShell>
  </template>;

export default Studio;
