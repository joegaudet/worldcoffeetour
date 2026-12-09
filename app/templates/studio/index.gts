import { pageTitle } from 'ember-page-title';
import type { TOC } from '@ember/component/template-only';
import type StudioIndexController from 'worldcoffeetour/controllers/studio/index';
import type StudioIndexRoute from 'worldcoffeetour/routes/studio/index';

const Posts: TOC<{
  Args: {
    model: Awaited<ReturnType<StudioIndexRoute['model']>>;
    controller: StudioIndexController;
  };
}> = <template>
  {{pageTitle "Posts · Studio"}}
  <@model.ui.PostsPage
    @list={{@model.list}}
    @status={{@controller.status}}
    @query={{@controller.q}}
    @onStatus={{@controller.pickStatus}}
    @onSearch={{@controller.search}}
    @onCheckInstagram={{@model.checkInstagram}}
    @onNewCapture={{@model.newCapture}}
    @onNewPost={{@model.newPost}}
    @onArchive={{@model.archive}}
    @onDelete={{@model.remove}}
  />
</template>;

export default Posts;
