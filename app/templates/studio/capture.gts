import { pageTitle } from 'ember-page-title';
import { array } from '@ember/helper';
import { ShellModal } from '@ember-joinery/ember';
import type { TOC } from '@ember/component/template-only';
import type StudioCaptureController from 'worldcoffeetour/controllers/studio/capture';
import type StudioCaptureRoute from 'worldcoffeetour/routes/studio/capture';

const Capture: TOC<{
  Args: {
    model: Awaited<ReturnType<StudioCaptureRoute['model']>>;
    controller: StudioCaptureController;
  };
}> = <template>
  {{pageTitle "Capture · Studio"}}
  {{! The key makes a new page for each post. }}
  {{!
    The whole screen. On the iPhone Duo the strip shows the edge of the camera, and the rail
    has the set of the capture (the ShellModalItems of the capture page).
  }}
  <ShellModal
    class="capture-surface"
    @label="Capture"
    @open={{if @controller.capture.leaving false true}}
    @railBackdrop="mirror"
    @railBackdropSource=".viewfinder-video"
  >
    {{#each (array @model) key="post.id" as |m|}}
      <m.ui.CapturePage
        @post={{m.post}}
        @step={{@controller.step}}
        @onSearchCafes={{m.searchCafes}}
        @onCafe={{m.setCafe}}
        @onNewCafe={{m.newCafe}}
        @onMedia={{m.media}}
        @onVoice={{m.voice}}
        @onTranscribe={{m.transcribe}}
        @onTranscript={{m.correct}}
        @onPolish={{m.polish}}
        @onDirect={{m.direct}}
        @onRemoveMedia={{m.removeMedia}}
        @onOrder={{m.order}}
        @onDelete={{m.remove}}
        @onSave={{m.save}}
        @onPublish={{m.publish}}
        @onSchedule={{m.schedule}}
        @interview={{m.interview}}
      />
    {{/each}}
  </ShellModal>
</template>;

export default Capture;
