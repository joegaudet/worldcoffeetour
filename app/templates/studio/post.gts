import { pageTitle } from 'ember-page-title';
import { array } from '@ember/helper';
import type { TOC } from '@ember/component/template-only';
import type StudioPostRoute from 'worldcoffeetour/routes/studio/post';

const Post: TOC<{
  Args: { model: Awaited<ReturnType<StudioPostRoute['model']>> };
}> = <template>
  {{pageTitle @model.post.title " · Studio"}}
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
    />
  {{/each}}
</template>;

export default Post;
