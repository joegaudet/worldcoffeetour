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
  {{#if @controller.crumbs.split}}
    {{! The open iPhone Duo: the list, and the post that the user chooses, side by side. }}
    <div class="studio-split">
      <div class="studio-split-list">
        <@model.ui.PostsPage
          @list={{@model.list}}
          @status={{@controller.status}}
          @query={{@controller.q}}
          @onStatus={{@controller.pickStatus}}
          @onSearch={{@controller.search}}
          @onArchive={{@model.archive}}
          @onDelete={{@model.remove}}
          @layout="cards"
        />
      </div>
      <div class="studio-split-detail">
        <p class="studio-split-empty" data-testid="studio-split-empty">Choose a
          post to see it here.</p>
      </div>
    </div>
  {{else}}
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
  {{/if}}
</template>;

export default Posts;
