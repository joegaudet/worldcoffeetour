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
  {{#if @controller.crumbs.split}}
    {{! The open iPhone Duo: the posts and this post, side by side. }}
    <div class="studio-split">
      <div class="studio-split-list">
        <@model.ui.PostsPane @selected={{@model.post.id}} />
      </div>
      <div class="studio-split-detail">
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
            @layout="review"
            @pane={{true}}
          />
        {{/each}}
      </div>
    </div>
  {{else}}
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
      />
    {{/each}}
  {{/if}}
</template>;

export default Post;
