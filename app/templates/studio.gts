import type { TOC } from '@ember/component/template-only';
import type StudioController from 'worldcoffeetour/controllers/studio';

const Studio: TOC<{
  Args: {
    model: typeof import('../../studio/index');
    controller: StudioController;
  };
}> = <template>
  <@model.StudioShell
    @pending={{@controller.studioCounts.pending}}
    @user={{@controller.user}}
  >{{outlet}}</@model.StudioShell>
</template>;

export default Studio;
