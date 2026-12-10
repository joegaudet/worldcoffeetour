import { Machine, State, transition } from '@switchyard-ts/core';

/** The step of a cafe capture that shows. */
export class CaptureStep extends State {
  declare private readonly brand: never;
  /** The camera is open: photos and clips. */
  static Shoot = CaptureStep.of('shoot');
  /** The microphone is open: the rating, the voice takes, the caption and the story. */
  static Tell = CaptureStep.of('tell');
  /** The check before the publish. */
  static Post = CaptureStep.of('post');
}

/** What the capture has now. The page gives it; the machine reads it in its guards. */
export interface CaptureFacts {
  /** The count of photos and clips that are uploaded. */
  shots: number;
  /** A rating is chosen. */
  rated: boolean;
  /** The count of voice takes. */
  takes: number;
  /** The caption has text. */
  captioned: boolean;
}

/** What a step still needs before it can open, in the words that the page shows. */
export type Missing =
  'a photo or a clip' | 'a rating' | 'a voice take' | 'a caption';

/**
 * The steps of a cafe capture as a chart. A step opens only when the capture has what the step
 * needs: Talk needs one photo or clip, and Post needs that, a rating, one voice take and a
 * caption. A step before the one that shows is always open. An event that its guard refuses
 * changes nothing: `missingFor` then says what the capture still needs.
 */
export class CaptureSteps extends Machine<CaptureStep> {
  readonly #facts: () => CaptureFacts;

  constructor(facts: () => CaptureFacts) {
    super();
    this.#facts = facts;
  }

  /** What Talk still needs. */
  get talkNeeds(): Missing[] {
    return this.#facts().shots > 0 ? [] : ['a photo or a clip'];
  }

  /** What Post still needs. */
  get postNeeds(): Missing[] {
    const { rated, takes, captioned } = this.#facts();
    return [
      ...this.talkNeeds,
      ...(rated ? [] : (['a rating'] as const)),
      ...(takes > 0 ? [] : (['a voice take'] as const)),
      ...(captioned ? [] : (['a caption'] as const)),
    ];
  }

  get talkOpen(): boolean {
    return this.talkNeeds.length === 0;
  }

  get postOpen(): boolean {
    return this.postNeeds.length === 0;
  }

  /** Back to the camera. It has no condition. */
  @transition({
    from: [CaptureStep.Tell, CaptureStep.Post],
    to: CaptureStep.Shoot,
  })
  toShoot() {}

  /** To Talk: forward from Shoot with one shot or more, or back from Post. */
  @transition({
    from: CaptureStep.Shoot,
    to: CaptureStep.Tell,
    guard: (m: CaptureSteps) => m.talkOpen,
  })
  @transition({ from: CaptureStep.Post, to: CaptureStep.Tell })
  toTalk() {}

  /** To Post, from Shoot or from Talk, when the capture has all that a post needs. */
  @transition({
    from: [CaptureStep.Shoot, CaptureStep.Tell],
    to: CaptureStep.Post,
    guard: (m: CaptureSteps) => m.postOpen,
  })
  toPost() {}

  /** What the step with this id still needs before it opens. Empty when it can open. */
  missingFor(id: string): Missing[] {
    if (id === 'tell' && this.state === CaptureStep.Shoot)
      return this.talkNeeds;
    if (id === 'post') return this.postNeeds;
    return [];
  }

  /** Sends the event that goes to the step with this id. Gives whether that step shows now. */
  go(id: string): boolean {
    if (id === 'shoot') this.toShoot();
    else if (id === 'tell') this.toTalk();
    else if (id === 'post') this.toPost();
    return this.state.value === id;
  }
}
