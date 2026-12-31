import { after, Machine, State, transition } from '@switchyard-ts/core';

/** What shows in the Ask phase. */
export class AskView extends State {
  declare private readonly brand: never;
  /** A message went to the Interviewer: the page waits for a question. */
  static Waiting = AskView.of('waiting');
  /** The last question shows. */
  static Question = AskView.of('question');
  /** Joe gave an answer, and the Interviewer reads it. The question stays on the screen. */
  static Thinking = AskView.of('thinking');
  /** The Interviewer did not answer, or the server refused the message. */
  static Failed = AskView.of('failed');
  /** "What you liked": the likes, before the copy. */
  static Liked = AskView.of('liked');
}

/** The phase of the Talk step that shows. */
export class TellPhase extends State<AskView> {
  declare private readonly brand: never;
  static Talk = TellPhase.of('talk');
  static Ask = TellPhase.of('ask', { children: AskView });
  static Suggest = TellPhase.of('suggest');
  static Direct = TellPhase.of('direct');
}

/** What the capture has now. The page gives it; the machine reads it in its guards. */
export interface TellFacts {
  /** The draft has an Interviewer. Without it, Ask is not a phase. */
  interview: boolean;
  /** The count of questions that the Interviewer asked. */
  questions: number;
  /** The last turn is an answer of the Interviewer that ended. */
  answered: boolean;
  /** The question that shows is the last one: the Interviewer can ask no more. */
  last: boolean;
  /** The count of answers of the Interviewer that ended. */
  replies: number;
  /** A turn of the Interviewer runs now. */
  running: boolean;
  /** The count of versions of the copy. */
  versions: number;
}

export type TellPhaseId = 'talk' | 'ask' | 'suggest' | 'direct';

/** A tab of the phase bar. */
export interface TellTab {
  id: TellPhaseId;
  label: string;
  n: number;
  current: boolean;
  done: boolean;
  /** A tap can open it. */
  open: boolean;
}

const LABELS: [TellPhaseId, string][] = [
  ['talk', 'Talk'],
  ['ask', 'Ask'],
  ['suggest', 'Suggest'],
  ['direct', 'Direct'],
];

const ALL = [
  TellPhase.Talk,
  TellPhase.Ask,
  TellPhase.Suggest,
  TellPhase.Direct,
];

/**
 * The phases of the Talk step as a chart, with the interview inside Ask. The phase bar renders
 * `tabs`, and each button of the page sends an event. An event that its guard refuses changes
 * nothing.
 */
export class TellPhases extends Machine<TellPhase> {
  readonly #facts: () => TellFacts;
  readonly #patience: number;
  /** The count of questions that ends the wait. */
  #awaiting = 0;
  /** The count of replies of the Interviewer when Joe gave his last answer. */
  #replied = 0;
  /** The last answer of Joe was to the last question. */
  #final = false;
  /** Why Ask failed, in the words that the page shows. */
  problem = '';

  constructor(facts: () => TellFacts, patience = 45_000) {
    super();
    this.#facts = facts;
    this.#patience = patience;
  }

  /** How long Ask waits for the Interviewer, in ms. */
  get patience(): number {
    return this.#patience;
  }

  get hasInterview(): boolean {
    return this.#facts().interview;
  }

  get hasVersion(): boolean {
    return this.#facts().versions > 0;
  }

  /** The Interviewer gave what the page waits for: a new question, or an answer with none. */
  get hasAnswer(): boolean {
    const { questions, answered } = this.#facts();
    return questions > 0 && (questions >= this.#awaiting || answered);
  }

  @transition({ from: ALL, to: TellPhase.Talk })
  toTalk() {}

  @transition({
    from: [TellPhase.Talk, TellPhase.Suggest, TellPhase.Direct],
    to: TellPhase.Ask,
    guard: (m: TellPhases) => m.hasInterview,
  })
  toAsk() {}

  @transition({ from: ALL, to: TellPhase.Suggest })
  toSuggest() {}

  @transition({
    from: ALL,
    to: TellPhase.Direct,
    guard: (m: TellPhases) => m.hasVersion,
  })
  toDirect() {}

  /** The page asked the Interviewer for a question. */
  @transition({
    from: [AskView.Waiting, AskView.Question, AskView.Thinking, AskView.Liked],
    to: AskView.Waiting,
  })
  request() {
    this.#awaiting = this.#facts().questions + 1;
    this.problem = '';
  }

  /** Joe gave an answer: a chip, his voice or the answer field. */
  @transition({
    from: [AskView.Question, AskView.Thinking],
    to: AskView.Thinking,
  })
  answer() {
    const { replies, running, last } = this.#facts();
    // The end of the turn that runs now is not a reply to this answer.
    this.#replied = replies + (running ? 1 : 0);
    this.#final = last;
  }

  /** The server refused the answer: Claude does not read it. */
  @transition({ from: AskView.Thinking, to: AskView.Question })
  refused() {}

  /** No reply came to an answer. That is not a failure: the question shows as before. */
  @after('patience', {
    from: AskView.Thinking,
    to: AskView.Question,
    guard: (m: TellPhases) => !m.isOver,
  })
  quiet() {}

  /** No reply came to the answer to the last question: the interview is at its end. */
  @after('patience', {
    from: AskView.Thinking,
    to: AskView.Liked,
    guard: (m: TellPhases) => m.isOver,
  })
  over() {}

  /**
   * The feed of the interview changed. A reply to an answer, or a new question, shows the
   * question. When no more question comes, "What you liked" opens: the page does not stay on a
   * question that has its answer.
   */
  @transition({
    from: AskView.Thinking,
    to: AskView.Liked,
    guard: (m: TellPhases) => m.hasReply && m.isOver,
  })
  @transition({
    from: AskView.Thinking,
    to: AskView.Question,
    guard: (m: TellPhases) => m.hasReply && !m.isOver,
  })
  @transition({
    from: AskView.Waiting,
    to: AskView.Liked,
    guard: (m: TellPhases) => m.hasAnswer && m.hasNoMore,
  })
  @transition({
    from: [AskView.Waiting, AskView.Failed],
    to: AskView.Question,
    guard: (m: TellPhases) => m.hasAnswer,
  })
  heard() {
    this.problem = '';
  }

  @after('patience', { from: AskView.Waiting, to: AskView.Failed })
  silent() {
    this.problem = 'Claude did not answer. Try again, or skip to the caption.';
  }

  /** The server refused a message of the page. */
  @transition({ from: AskView.Waiting, to: AskView.Failed })
  fail(problem: string) {
    this.problem = problem;
  }

  /** Try again: the page sends its message again. */
  @transition({ from: AskView.Failed, to: AskView.Waiting })
  retry() {
    this.problem = '';
  }

  @transition({
    from: [AskView.Waiting, AskView.Question, AskView.Thinking, AskView.Failed],
    to: AskView.Liked,
  })
  liked() {}

  /** A reply of the Interviewer ended after the last answer of Joe. */
  get hasReply(): boolean {
    return this.#facts().replies > this.#replied;
  }

  /** The Interviewer answered with no new question: it has no more to ask. */
  get hasNoMore(): boolean {
    const { questions, answered } = this.#facts();
    return questions > 0 && answered;
  }

  /** No more question comes: Joe answered the last one, or the Interviewer has no more to ask. */
  get isOver(): boolean {
    return this.#final || this.hasNoMore;
  }

  /** The Interviewer works: on a question, or on an answer of Joe. */
  get thinking(): boolean {
    return this.matches(AskView.Waiting) || this.matches(AskView.Thinking);
  }

  get id(): TellPhaseId {
    return this.state.value as TellPhaseId;
  }

  /** The tabs of the phase bar. Ask is a tab only when the draft has an interview. */
  get tabs(): TellTab[] {
    const { interview, questions, versions } = this.#facts();
    const shown = LABELS.filter(([id]) => id !== 'ask' || interview);
    const at = shown.findIndex(([id]) => id === this.id);
    return shown.map(([id, label], i) => ({
      id,
      label,
      n: i + 1,
      current: i === at,
      done: i < at,
      // Ask opens when it has a question. Suggest is always open: the user can write the caption
      // there with no polish. Direct opens when there is a version to change.
      open:
        id === 'talk' ||
        id === 'suggest' ||
        (id === 'ask' ? questions > 0 : versions > 0),
    }));
  }

  /** Sends the event that goes to the phase with this id. Gives whether that phase shows now. */
  go(id: TellPhaseId): boolean {
    if (id === 'talk') this.toTalk();
    else if (id === 'ask') this.toAsk();
    else if (id === 'suggest') this.toSuggest();
    else this.toDirect();
    return this.id === id;
  }
}
