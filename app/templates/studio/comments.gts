import { pageTitle } from 'ember-page-title';
import type { TOC } from '@ember/component/template-only';
import type StudioCommentsRoute from 'worldcoffeetour/routes/studio/comments';

const Comments: TOC<{
  Args: { model: Awaited<ReturnType<StudioCommentsRoute['model']>> };
}> = <template>
  {{pageTitle "Comments · Studio"}}
  <@model.ui.CommentsPage
    @data={{@model.data}}
    @onSetState={{@model.setState}}
  />
</template>;

export default Comments;
