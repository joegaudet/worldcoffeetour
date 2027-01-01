import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { fn } from '@ember/helper';
import { on } from '@ember/modifier';
import { registerDestructor } from '@ember/destroyable';
import { buildWaiter } from '@ember/test-waiters';
import type Owner from '@ember/owner';
import { modifier } from 'ember-modifier';
import { machine } from '@switchyard-ts/ember';
import { Icon } from '@ember-joinery/ember';
import { cleanFillers } from '../server/fillers';
import { Dictation, DictationState } from './dictation';
import { Mic } from './icons';
import type { DirectAnswer } from './capture-page';

const waiter = buildWaiter('dictate');
/** The long text fields: a text area, and a rich text editor. A short field has the keyboard. */
const FIELDS = 'textarea, [contenteditable="true"]';

interface Field {
  name: string;
  element: HTMLElement;
  /** The box around the field: the microphone is in its corner. */
  host: HTMLElement;
}

interface Signature {
  Element: HTMLDivElement;
  Args: {
    /** Turns a recording into text (the `direction` route of a post). */
    onSpeech: (take: Blob) => Promise<DirectAnswer>;
  };
  Blocks: { default: [] };
}

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * Dictation into each long text field of its block. A tap on the microphone of a field starts
 * the recording, and the next tap stops it. The words go in at the cursor, with no fillers.
 */
export default class Dictate extends Component<Signature> {
  dictation = machine(this, new Dictation());
  @tracked fields: Field[] = [];
  @tracked seconds = 0;
  #recorder: MediaRecorder | null = null;
  #timer: ReturnType<typeof setInterval> | undefined;
  #touched = new WeakSet<HTMLElement>();

  constructor(owner: Owner, args: Signature['Args']) {
    super(owner, args);
    registerDestructor(this, () => {
      if (this.dictation.can.cancel) this.dictation.cancel();
      this.#end();
    });
  }

  /** Finds the fields of the block, now and after each change of the block. */
  scan = modifier((root: HTMLElement) => {
    const find = () => {
      const found = [...root.querySelectorAll<HTMLElement>(FIELDS)].filter(
        (element) => element.parentElement,
      );
      if (
        found.length === this.fields.length &&
        found.every((element, i) => element === this.fields[i]?.element)
      )
        return;
      this.fields = found.map((element, i) => {
        const host = element.parentElement!;
        host.classList.add('dictate-host');
        return {
          element,
          host,
          name:
            element.getAttribute('aria-label') ??
            (element as HTMLTextAreaElement).labels?.[0]?.textContent?.trim() ??
            element.getAttribute('name') ??
            `field ${i + 1}`,
        };
      });
    };
    // A field that had the cursor keeps its cursor; the words go to the end of the others.
    const touch = (event: FocusEvent) =>
      this.#touched.add(event.target as HTMLElement);
    root.addEventListener('focusin', touch);
    // After the render: the list is a value that the render reads.
    queueMicrotask(find);
    const watch = new MutationObserver(find);
    watch.observe(root, { childList: true, subtree: true });
    return () => {
      watch.disconnect();
      root.removeEventListener('focusin', touch);
    };
  });

  get listening(): boolean {
    return this.dictation.matches(DictationState.Listening);
  }

  get busy(): boolean {
    return this.dictation.matches(DictationState.Writing);
  }

  isActive = (field: Field) =>
    !this.dictation.matches(DictationState.Idle) &&
    this.dictation.field === field.name;
  isOn = (field: Field) => this.listening && this.isActive(field);
  /** A second field cannot start, and a field cannot stop while its words are written. */
  isOff = (field: Field) =>
    this.isOn(field) ? false : !this.dictation.can.listen;
  label = (field: Field) =>
    `${this.isOn(field) ? 'Stop the dictation into' : 'Dictate into'} ${field.name}`;

  get status(): string {
    if (this.listening)
      return `Listening · ${clock(this.seconds)}. Your words go in at the cursor.`;
    if (this.busy) return 'Writing down what you said…';
    return this.dictation.message;
  }

  tap = (field: Field) => {
    if (this.isOn(field)) this.#recorder?.stop();
    else if (this.dictation.can.listen) void this.#listen(field);
  };

  async #listen(field: Field) {
    this.dictation.listen(field.name);
    this.seconds = 0;
    const token = waiter.beginAsync();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ['audio/mp4', 'audio/webm'].find((t) =>
        MediaRecorder.isTypeSupported(t),
      );
      const recorder = new MediaRecorder(
        stream,
        type ? { mimeType: type } : undefined,
      );
      const chunks: Blob[] = [];
      recorder.addEventListener('dataavailable', (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      });
      recorder.addEventListener('stop', () => {
        this.#end();
        stream.getTracks().forEach((track) => track.stop());
        const take = new Blob(chunks, {
          type: recorder.mimeType || type || 'audio/webm',
        });
        void this.#write(field, take);
      });
      const started = Date.now();
      this.#timer = setInterval(() => {
        this.seconds = Math.floor((Date.now() - started) / 1000);
      }, 250);
      recorder.start();
      this.#recorder = recorder;
    } catch {
      this.#end();
      if (this.dictation.can.fail)
        this.dictation.fail(
          'Allow the microphone in your browser settings, then try again.',
        );
    } finally {
      waiter.endAsync(token);
    }
  }

  #end() {
    clearInterval(this.#timer);
    this.#recorder = null;
  }

  async #write(field: Field, take: Blob) {
    // The page went away while the field listened: nothing is written.
    if (!this.dictation.can.stopListening) return;
    this.dictation.stopListening();
    const token = waiter.beginAsync();
    try {
      const answer = await this.args.onSpeech(take);
      if (!this.dictation.can.wrote) return;
      if (!answer.ok) return this.dictation.fail(answer.message);
      const words = cleanFillers(answer.text).text.trim();
      if (words) insert(field.element, words, this.#touched.has(field.element));
      this.dictation.wrote();
    } catch (error) {
      if (this.dictation.can.fail)
        this.dictation.fail((error as Error).message);
    } finally {
      waiter.endAsync(token);
    }
  }

  <template>
    <div class="dictate" data-testid="dictate" {{this.scan}} ...attributes>
      {{yield}}
      {{#each this.fields key="element" as |field|}}
        {{#in-element field.host insertBefore=null}}
          <button
            type="button"
            class="dictate-button {{if (this.isOn field) 'is-on'}}"
            data-testid="dictate-button"
            aria-label={{this.label field}}
            aria-pressed={{if (this.isOn field) "true" "false"}}
            disabled={{this.isOff field}}
            {{on "click" (fn this.tap field)}}
          >{{#if (this.isOn field)}}<span
                class="dictate-stop"
              ></span>{{else}}<Icon @icon={{Mic}} />{{/if}}</button>
          {{#if (this.isActive field)}}
            <p
              class="dictate-status {{if this.listening 'is-on'}}"
              role="status"
              data-testid="dictate-status"
            >{{this.status}}</p>
          {{/if}}
        {{/in-element}}
      {{/each}}
    </div>
  </template>
}

/**
 * Puts the words into the field at its cursor, in place of the text that is selected. With no
 * cursor (`atCursor` false) they go to the end. A space comes before the words when text is
 * before them.
 */
function insert(element: HTMLElement, words: string, atCursor: boolean) {
  const area = element instanceof HTMLTextAreaElement ? element : null;
  if (!atCursor) {
    area?.setSelectionRange(area.value.length, area.value.length);
    if (!area) getSelection()?.selectAllChildren(element);
    if (!area) getSelection()?.collapseToEnd();
  }
  element.focus();
  const before = area
    ? area.value.slice(0, area.selectionStart)
    : (element.textContent ?? '');
  const text = before && !/\s$/.test(before) ? ` ${words}` : words;
  // shortcut: `execCommand` is the one call that writes at the cursor of a text area and of a
  // rich text editor, and that sends the `input` event the form listens to. Use the editor's own
  // API when a browser drops the command.
  document.execCommand('insertText', false, text);
}
