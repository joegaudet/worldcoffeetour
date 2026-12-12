import { Machine, State, transition } from '@switchyard-ts/core';

/** Where the dictation into a text field is. */
export class DictationState extends State {
  declare private readonly brand: never;
  /** No field listens. */
  static Idle = DictationState.of('idle');
  /** The microphone records for one field. */
  static Listening = DictationState.of('listening');
  /** The server turns the recording into text. */
  static Writing = DictationState.of('writing');
  /** The microphone or the server gave an error. The message shows at the field. */
  static Failed = DictationState.of('failed');
}

/**
 * The dictation into the text fields of one form (studio/dictate.gts). One field listens at a
 * time: `field` is its name. The component records and writes; the machine says what is permitted.
 */
export class Dictation extends Machine<DictationState> {
  field: string | null = null;
  message = '';

  /** A tap on the microphone of a field. Not permitted while a field listens or is written. */
  @transition({
    from: [DictationState.Idle, DictationState.Failed],
    to: DictationState.Listening,
  })
  listen(field: string) {
    this.field = field;
    this.message = '';
  }

  /** The second tap: the recording goes to the server. */
  @transition({ from: DictationState.Listening, to: DictationState.Writing })
  stopListening() {}

  /** The words are in the field. */
  @transition({ from: DictationState.Writing, to: DictationState.Idle })
  wrote() {
    this.field = null;
  }

  /** The page goes away, or the field does: nothing is written. */
  @transition({
    from: [DictationState.Listening, DictationState.Writing],
    to: DictationState.Idle,
  })
  cancel() {
    this.field = null;
  }

  @transition({
    from: [DictationState.Listening, DictationState.Writing],
    to: DictationState.Failed,
  })
  fail(message: string) {
    this.message = message;
  }
}
