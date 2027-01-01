import { pageTitle } from 'ember-page-title';
import { array, fn } from '@ember/helper';
import type { TOC } from '@ember/component/template-only';
import type StudioPostController from 'worldcoffeetour/controllers/studio/post';
import type StudioPostRoute from 'worldcoffeetour/routes/studio/post';

const Post: TOC<{
  Args: {
    model: Awaited<ReturnType<StudioPostRoute['model']>>;
    controller: StudioPostController;
  };
}> = <template>
  {{pageTitle @model.post.title " · Studio"}}
  {{! On the open iPhone Duo the posts are beside this post. The page is in one place for each
      posture: a fold keeps it, and the changes that are not saved. }}
  <div class={{if @controller.crumbs.split "studio-split"}}>
    {{#if @controller.crumbs.split}}
      <div class="studio-split-list">
        <@model.ui.PostsPane @selected={{@model.post.id}} />
      </div>
    {{/if}}
    <div class={{if @controller.crumbs.split "studio-split-detail"}}>
      {{! The key makes a new page for each post, so its form and editor start again. }}
      {{#each (array @model) key="post.id" as |m|}}
        <m.ui.PostPage
          @post={{m.post}}
          @onSave={{m.save}}
          @onStatus={{m.setStatus}}
          @onDelete={{m.remove}}
          @onSearchCafes={{m.searchCafes}}
          @onCafe={{m.setCafe}}
          @onNewCafe={{m.newCafe}}
          @onUploadPhoto={{m.uploadPhoto}}
          @onPhotoCaption={{m.photoCaption}}
          @onPhotoOrder={{m.photoOrder}}
          @onRemovePhoto={{m.removePhoto}}
          @editing={{@controller.edit}}
          @onEdit={{@controller.setEdit}}
          @onInterview={{fn @controller.interview m.post.id}}
          @onSpeech={{m.speech}}
          @layout={{if @controller.crumbs.split "review"}}
          @pane={{@controller.crumbs.split}}
        />
      {{/each}}
    </div>
  </div>
</template>;

export default Post;
