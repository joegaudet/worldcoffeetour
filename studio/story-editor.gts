import Component from '@glimmer/component';
import { modifier } from 'ember-modifier';
import { registerDestructor } from '@ember/destroyable';
import type Owner from '@ember/owner';
import type { Editor as TiptapEditor } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import type { ControlSignature } from '@ember-formwright/ember';
import { Connection, DocSession } from '@dovetail-ts/core';
import { MemoryDocStorage } from '@dovetail-ts/crdt';
import { yjsEngine } from '@dovetail-ts/crdt-yjs';
import { LiveDoc } from '@dovetail-ts/ember';
import { Editor } from '@dovetail-ts/ember/editor';
import { inPageServer } from '@dovetail-ts/server/browser';

const JOE = { id: 'joe', name: 'Joe', color: '#b45309' };
// One array for each control: a new array makes a new Tiptap editor (Dovetail <Editor @extensions>).
const EXTENSIONS = [Markdown];

/**
 * The story of a post, in the Dovetail editor (Tiptap), as a Formwright control. The value is
 * Markdown. The document lives in the page (an in-page Dovetail server), so nothing syncs yet:
 * a real transport (SSE to a Dovetail server) can replace `inPageServer` with no change here.
 */
export default class StoryEditor extends Component<ControlSignature<string>> {
  readonly doc: LiveDoc;

  constructor(owner: Owner, args: ControlSignature<string>['Args']) {
    super(owner, args);
    const page = inPageServer();
    const connection = new Connection({ transport: () => page.connect() });
    // The state of a connection is tracked, so it connects after the render that made it.
    void Promise.resolve().then(() => connection.connect());
    const handle = yjsEngine().create();
    const room = `story:${args.name}`;
    this.doc = new LiveDoc(room, handle, () =>
      Promise.resolve(
        new DocSession({
          connection,
          room,
          doc: 'body',
          handle,
          storage: new MemoryDocStorage(),
        }),
      ),
    );
    registerDestructor(this, () => {
      void this.doc.destroy();
      connection.close();
      page.server.close();
    });
  }

  /** Puts the Markdown of `@value` into the empty document once, then reports each edit. */
  wire = modifier(
    (_element: HTMLElement, [editor]: [TiptapEditor | undefined]) => {
      if (!editor) return;
      let live = true;
      const report = () => this.args.onChange(editor.getMarkdown());
      void this.doc.ready.then(() => {
        if (!live) return;
        const markdown = this.args.value ?? '';
        // Only an empty document gets the story: a synced document later keeps its own text.
        if (editor.isEmpty && markdown)
          editor.commands.setContent(markdown, {
            contentType: 'markdown',
            emitUpdate: false,
          });
        editor.on('update', report);
      });
      return () => {
        live = false;
        editor.off('update', report);
      };
    },
  );

  <template>
    <Editor
      @doc={{this.doc}}
      @user={{JOE}}
      @label={{if @label @label "Story"}}
      @extensions={{EXTENSIONS}}
      class="story-editor"
      as |e|
    >
      <span hidden {{this.wire e.editor}}></span>
    </Editor>
  </template>
}
