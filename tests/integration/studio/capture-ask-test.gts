import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render, settled } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import { FakeChatConnection } from '@foreman-ts/test-support';
import {
  clipSpeechToText,
  silentAmplitude,
  type SpeechSession,
  type SpeechToText,
  type Transcriber,
  type Transcript,
} from '@foreman-ts/voice';
import CapturePage, {
  type DirectAnswer,
  type InterviewLink,
  type PolishAnswer,
  type PolishRequest,
  type PublishAnswer,
} from '../../../studio/capture-page';
import type { Like } from '../../../studio/interview-types';
import type { PostResult, StudioPostDetail } from '../../../studio/types';
import { StudioCaptureHarness } from 'worldcoffeetour/tests/harnesses/studio-capture.harness';

const post = (over: Partial<StudioPostDetail> = {}): StudioPostDetail => ({
  id: 'p',
  slug: 'capture-202612081000',
  status: 'draft',
  title: 'New capture',
  caption: '',
  story: null,
  rating: null,
  visited_on: '2026-12-08',
  tasting: null,
  published_at: null,
  publish_at: null,
  publish_error: null,
  cafe: null,
  photos: [
    {
      id: 'p1',
      url: '/p1.jpg',
      caption: 'Cortado',
      width: 10,
      height: 10,
      media_type: 'image/jpeg',
      poster_url: null,
    },
  ],
  narrations: [],
  instagram: { children: [], container: null, media: null, permalink: null },
  created_by: null,
  source: 'studio',
  can: { update: true, publish: true, delete: true },
  needs: [],
  ...over,
});

/** The post after the first take: the route uploads it and transcribes it. */
const talked = post({
  narrations: [
    {
      id: 't1',
      url: '/t1.m4a',
      media_type: 'audio/mp4',
      duration_seconds: 41,
      transcript: 'So this is Metropolis. The Kenyan was bright.',
      status: 'transcribed',
    },
  ],
});

/** A question as the `ask` tool of the server sends it (SERVER-NOTES.md, 4). */
const question = (n: number, text: string) => ({
  id: `a${n}`,
  by: 'interviewer',
  parent: n > 1 ? `a${n - 1}` : null,
  parts: [
    {
      type: 'ui' as const,
      spec: {
        root: 'question',
        elements: {
          question: {
            type: 'PhotoQuestion',
            props: {
              photoId: 'p1',
              question: text,
              why: 'From your cortado shot.',
              options: ['Silky milk', 'The rosetta'],
              kind: 'like',
            },
          },
        },
        state: {},
      },
    },
  ],
});

/** The `record_like` call of the Interviewer, with the like that the server saved. */
const recorded = (turn: string, like: Like) => ({
  type: 'tool-call',
  id: `rec-${like.id}`,
  attributes: {
    name: 'record_like',
    arguments: {
      text: like.text,
      kind: like.kind,
      photoId: like.photoId,
      via: like.via,
    },
    state: 'succeeded',
    result: { ...like },
    error: null,
    trimmed: false,
    outputHandle: null,
  },
  relationships: { turn: { data: { type: 'turn', id: turn } } },
});

/**
 * A microphone that stays open. A pause ends a clip: the clip goes to the transcriber of the
 * page, and its text comes back as a final transcript while the microphone listens.
 * It stands in for `clipSpeechToText` with `endOnSilence`: the text has `utterance: true`, and
 * each listener of the session gets it.
 */
class PausingMic {
  #transcriber: Transcriber | null = null;
  #listeners = new Set<(t: Transcript) => void>();
  open = false;

  speech = (transcriber: Transcriber): SpeechToText => {
    this.#transcriber = transcriber;
    return { listen: () => this.#listen() };
  };

  #listen(): Promise<SpeechSession> {
    this.open = true;
    return Promise.resolve({
      amplitude: silentAmplitude,
      onTranscript: (listener) => {
        this.#listeners.add(listener);
        return () => this.#listeners.delete(listener);
      },
      stop: () => {
        this.open = false;
        return Promise.resolve('');
      },
      cancel: () => (this.open = false),
    });
  }

  /** Joe stops talking for a moment: the clip so far is sent. */
  async pause() {
    const text = await this.#transcriber!.transcribe(
      new Blob(['clip'], { type: 'audio/webm' }),
    );
    for (const listener of this.#listeners)
      listener({ text, final: true, utterance: true });
    await settled();
  }
}

/** A microphone for the real `clipSpeechToText`: each record gives one clip. */
const clipMic = {
  record: () =>
    Promise.resolve({
      stop: () => Promise.resolve(new Blob(['clip'], { type: 'audio/webm' })),
      cancel: () => {},
      amplitude: silentAmplitude,
    }),
};

const fail = () =>
  Promise.resolve<PostResult>({ ok: false, message: 'Not in this test.' });
const none = () => Promise.resolve([]);
const noPublish = () =>
  Promise.resolve<PublishAnswer>({ ok: false, message: 'no' });
const polished: PolishAnswer = {
  ok: true,
  caption: 'Metropolis. Silky milk. #worldcoffeetour',
  story: 'The Kenyan was bright.',
  edits: [],
  checks: [],
  tone: { sounds_like_joe: true, notes: [] },
};

module('Integration | Studio | capture page: the Ask phase', function (hooks) {
  setupRenderingTest(hooks);

  /** The page with the Interviewer, a fake connection and a microphone that stays open. */
  async function setup(
    options: {
      said?: string[];
      polish?: (input: PolishRequest) => Promise<PolishAnswer>;
      speech?: (transcriber: Transcriber) => SpeechToText;
    } = {},
  ) {
    const connection = new FakeChatConnection({
      session: 'capture:p',
      settle: settled,
    });
    const interview: InterviewLink = { connection, user: 'joe' };
    const mic = new PausingMic();
    const takes: Blob[] = [];
    const voice = (take: Blob) => {
      takes.push(take);
      return Promise.resolve<PostResult>({ ok: true, post: talked });
    };
    const said = [...(options.said ?? [])];
    const direct = () =>
      Promise.resolve<DirectAnswer>({ ok: true, text: said.shift() ?? '' });
    const polishes: PolishRequest[] = [];
    const polish = (input: PolishRequest) => {
      polishes.push(input);
      return options.polish?.(input) ?? Promise.resolve(polished);
    };
    const p = post();
    const speech = options.speech ?? mic.speech;
    await render(
      <template>
        <CapturePage
          @post={{p}}
          @onSearchCafes={{none}}
          @onCafe={{fail}}
          @onNewCafe={{fail}}
          @onMedia={{fail}}
          @onVoice={{voice}}
          @onTranscribe={{fail}}
          @onDirect={{direct}}
          @onPolish={{polish}}
          @onSave={{fail}}
          @onPublish={{noPublish}}
          @interview={{interview}}
          @speech={{speech}}
          @patience={{5}}
        />
      </template>,
    );
    const page = new StudioCaptureHarness(ember());
    await page.step('Rate and tell');
    return { page, connection, mic, takes, polishes };
  }

  /** The texts of the messages that the page sent to the Interviewer. */
  const messages = (connection: FakeChatConnection) =>
    connection.sent.flatMap((c) =>
      c.type === 'message' ? [(c as unknown as { text: string }).text] : [],
    );

  test('with the mic open, a transcribed take stays in Talk (dictation); "Ask me" then opens Ask with question 1', async function (assert) {
    const { page, connection, mic, takes } = await setup();
    await page.phases.should.deep.equal(['Talk', 'Ask', 'Suggest', 'Direct']);
    await page.talk();
    await page.listening.should.equal(true);
    await mic.pause();
    assert.strictEqual(takes.length, 1, 'the clip is a take');
    await page.phase.should.equal('Talk');
    await page.listening.should.equal(true);
    assert.deepEqual(messages(connection), [], 'Claude does not cut in');
    await mic.pause();
    assert.strictEqual(takes.length, 2, 'the next clip is a take too');
    await page.askMe();
    await page.phase.should.equal('Ask');
    assert.deepEqual(messages(connection), ['Ask me.']);
    await connection.agentTurn(question(1, 'And the cortado itself?'));
    await page.question.should.equal('And the cortado itself?');
    await page.askCount.should.equal('Question 1 of 3');
    await page.listening.should.equal(true);
  });

  test('"Ask me" opens Ask with no take', async function (assert) {
    const { page, connection } = await setup();
    await page.askMe();
    await page.phase.should.equal('Ask');
    assert.deepEqual(messages(connection), ['Ask me.']);
  });

  test('a question shows when the feed gives no user turn (the real server)', async function (assert) {
    const { page, connection } = await setup();
    await page.askMe();
    // Foreman 0.2.0 does not publish the user turn: the parent of the question is not in the page.
    await connection.agentTurn({
      ...question(1, 'And the cortado itself?'),
      parent: 'user-turn-not-in-the-feed',
    });
    await page.question.should.equal('And the cortado itself?');
    assert.deepEqual(messages(connection), ['Ask me.']);
  });

  test('the wave of the open mic follows the level of the voice', async function (assert) {
    const { page } = await setup();
    await page.talk();
    await new Promise((done) => requestAnimationFrame(done));
    assert.true((await page.openMicWave()).includes('--level'));
  });

  test('in Ask the open mic is compact, and Skip and Next stay at the bottom', async function (assert) {
    const { page, connection } = await setup();
    assert.strictEqual(await page.openMicSize(), '', 'full size in Talk');
    await page.askMe();
    await connection.agentTurn(question(1, 'And the cortado itself?'));
    assert.strictEqual(await page.openMicSize(), 'compact');
    assert.true(await page.askActionsPinned());
  });

  test('a typed answer goes to the Interviewer and shows in the log as typed', async function (assert) {
    const { page, connection } = await setup();
    await page.askMe();
    await connection.agentTurn(question(1, 'And the cortado itself?'));
    await page.typeAnswer('It came in a paper cup.');
    assert.deepEqual(messages(connection), [
      'Ask me.',
      'It came in a paper cup.',
    ]);
    assert.deepEqual(await page.askLog(), [
      'Claude: And the cortado itself?',
      'You · typed: It came in a paper cup.',
    ]);
  });

  test('the log has the lines of Claude and of Joe apart, and says how Joe gave each answer', async function (assert) {
    const { page, connection } = await setup();
    await page.askMe();
    await connection.agentTurn(question(1, 'And the cortado itself?'));
    await page.tapChip('Silky milk');
    await page.nextQuestion();
    await connection.agentTurn(question(2, 'And the room?'));
    await page.typeAnswer('Loud, but warm.');
    assert.deepEqual(await page.askLog(), [
      'Claude: And the cortado itself?',
      'You · tapped: Silky milk',
      'Claude: And the room?',
      'You · typed: Loud, but warm.',
    ]);
    await page.question.should.equal('And the room?');
  });

  test('when the Interviewer does not answer, Ask says so; Try again asks again', async function (assert) {
    const { page, connection } = await setup();
    await page.askMe();
    await page.askProblem.should.equal(
      'Claude did not answer. Try again, or skip to the caption.',
    );
    assert.dom('.capture').doesNotIncludeText('comes in a moment');
    await page.retryAsk();
    assert.deepEqual(messages(connection), ['Ask me.', 'Ask me.']);
    await connection.agentTurn(question(1, 'And the cortado itself?'));
    await page.question.should.equal('And the cortado itself?');
  });

  test('a chip tap goes to the Interviewer as the answer; the like it records goes to the polish', async function (assert) {
    const { page, connection, polishes } = await setup();
    await page.askMe();
    await connection.agentTurn(question(1, 'And the cortado itself?'));
    await page.tapChip('Silky milk');
    assert.deepEqual(messages(connection), ['Ask me.', 'Like: Silky milk']);
    const like: Like = {
      id: 'l1',
      kind: 'like',
      text: 'Silky milk',
      photoId: 'p1',
      via: 'tap',
    };
    await connection.resource(recorded('a1', like));
    await page.skip();
    await settled();
    await page.phase.should.equal('Suggest');
    assert.deepEqual(polishes[0]?.interview, { likes: [like], asked: 1 });
  });

  test('an answer while the turn of Claude still runs waits for the end of the turn, then goes', async function (assert) {
    const { page, connection } = await setup();
    await page.askMe();
    // Foreman shows a question before its turn ends, and refuses each message until then.
    await connection.session$('submit', ['interviewer']);
    await connection.agentTurn(question(1, 'And the cortado itself?'));
    await page.tapChip('Silky milk');
    assert.deepEqual(messages(connection), ['Ask me.']);
    await connection.session$('agentDone');
    assert.deepEqual(messages(connection), ['Ask me.', 'Like: Silky milk']);
  });

  test('a spoken answer goes to the Interviewer and shows; the like it records goes to the polish', async function (assert) {
    const { page, connection, mic, polishes } = await setup({
      said: ['The milk was really silky.'],
    });
    await page.askMe();
    await connection.agentTurn(question(1, 'And the cortado itself?'));
    await page.talk();
    await mic.pause();
    assert.deepEqual(messages(connection), [
      'Ask me.',
      'The milk was really silky.',
    ]);
    await page.said.should.equal('The milk was really silky.');
    const like: Like = {
      id: 'l2',
      kind: 'like',
      text: 'The milk was really silky.',
      photoId: 'p1',
      via: 'said',
    };
    await connection.resource(recorded('a1', like));
    await page.skip();
    await settled();
    assert.deepEqual(polishes[0]?.interview?.likes, [like]);
  });

  test('more narration goes to the Interviewer, and the mic stays open', async function (assert) {
    const { page, connection, mic } = await setup({
      said: ['Big windows, lots of sun.', 'And the guy at the bar was great.'],
    });
    await page.talk();
    await mic.pause();
    await page.askMe();
    await mic.pause();
    await page.listening.should.equal(true);
    await mic.pause();
    await page.listening.should.equal(true);
    assert.deepEqual(messages(connection), [
      'Ask me.',
      'Big windows, lots of sun.',
      'And the guy at the bar was great.',
    ]);
    await page.stopListening();
    await page.listening.should.equal(false);
    assert.false(mic.open, 'a tap on the mic closes it');
  });

  test('Next question asks for the next one; after the third, What you liked, then Suggest', async function (assert) {
    const { page, connection, polishes } = await setup();
    await page.askMe();
    await connection.agentTurn(question(1, 'And the cortado itself?'));
    await page.nextQuestion();
    assert.deepEqual(messages(connection), ['Ask me.', 'Next question.']);
    await connection.agentTurn(question(2, 'The room?'));
    await connection.agentTurn(question(3, 'The guy at the bar was…?'));
    await page.question.should.equal('The guy at the bar was…?');
    await page.askCount.should.equal('Question 3 of 3');
    await page.whatYouLiked();
    await page.suggest();
    await settled();
    await page.phase.should.equal('Suggest');
    assert.deepEqual(polishes[0]?.interview, { likes: [], asked: 3 });
  });

  test('after the answer to the third question, What you liked opens with no tap', async function () {
    const { page, connection } = await setup();
    await page.askMe();
    await connection.agentTurn(question(1, 'And the cortado itself?'));
    await connection.agentTurn(question(2, 'The room?'));
    await connection.agentTurn(question(3, 'The guy at the bar was…?'));
    await page.heading.should.equal('The guy at the bar was…?');
    await page.typeAnswer('He knew his beans.');
    await page.heading.should.equal('What you liked');
  });

  test('when the Interviewer is done, What you liked lists each like with Drop; the polish gets the kept ones', async function (assert) {
    const { page, connection, mic, polishes } = await setup({
      said: ['The milk was really silky.'],
    });
    await page.askMe();
    await connection.agentTurn(question(1, 'And the cortado itself?'));
    await page.tapChip('The rosetta');
    await page.talk();
    await mic.pause();
    const tapped: Like = {
      id: 'l1',
      kind: 'like',
      text: 'The rosetta',
      photoId: 'p1',
      via: 'tap',
    };
    const said: Like = {
      id: 'l2',
      kind: 'like',
      text: 'The milk was really silky.',
      photoId: 'p1',
      via: 'said',
    };
    await connection.resource(recorded('a1', tapped), recorded('a1', said));
    await connection.agentTurn({
      id: 'a2',
      by: 'interviewer',
      parent: 'a1',
      text: 'That is all I need.',
    });
    await page.whatYouLiked();
    await page.heading.should.equal('What you liked');
    await page.liked.should.deep.equal([
      'The rosetta TAPPED · CORTADO',
      'The milk was really silky. SAID · CORTADO',
    ]);
    await page.listening.should.equal(false);
    await page.dropLike('The rosetta');
    await page.liked.should.deep.equal([
      'The milk was really silky. SAID · CORTADO',
    ]);
    await page.suggest();
    await settled();
    await page.phase.should.equal('Suggest');
    assert.deepEqual(polishes[0]?.interview, { likes: [said], asked: 1 });
  });

  test('One more asks the Interviewer for another question', async function (assert) {
    const { page, connection } = await setup();
    await page.askMe();
    await connection.agentTurn(question(1, 'And the cortado itself?'));
    await connection.agentTurn({
      id: 'a2',
      by: 'interviewer',
      parent: 'a1',
      text: 'That is all I need.',
    });
    await page.whatYouLiked();
    await page.oneMore();
    assert.deepEqual(messages(connection), ['Ask me.', 'One more question.']);
    await connection.agentTurn(question(3, 'The room?'));
    await page.question.should.equal('The room?');
  });

  test('Suggest marks each line from an answer with ASK and its photo; Drop takes the line out and drops the like', async function (assert) {
    const like: Like = {
      id: 'l1',
      kind: 'like',
      text: 'Silky milk',
      photoId: 'p1',
      via: 'tap',
    };
    const marked: PolishAnswer = {
      ...polished,
      caption: 'Metropolis. The milk was silky. #worldcoffeetour',
      edits: [
        {
          kind: 'speech',
          before: 'So this is Metropolis',
          after: 'Metropolis',
          reason: 'filler',
          revertible: true,
          source: 'talk',
          likeId: null,
          photoId: null,
        },
        {
          kind: 'ask',
          before: '',
          after: ' The milk was silky.',
          reason: 'a like',
          revertible: true,
          source: 'ask',
          likeId: 'l1',
          photoId: 'p1',
        },
      ],
    };
    const { page, connection, polishes } = await setup({
      polish: () => Promise.resolve(marked),
    });
    await page.askMe();
    await connection.agentTurn(question(1, 'And the cortado itself?'));
    await connection.resource(recorded('a1', like));
    await page.skip();
    await settled();
    await page.edits.should.deep.equal([
      'So this is Metropolis → Metropolis Undo',
      'ASK · CORTADO + The milk was silky. Drop',
    ]);
    await page.dropEdit(2);
    assert.strictEqual(
      await page.value('Caption'),
      'Metropolis. #worldcoffeetour',
    );
    await page.giveDirection();
    await page.direct('Shorter');
    await settled();
    assert.deepEqual(polishes[1]?.interview?.likes, []);
  });

  test('with no `endOnSilence` a tap ends the clip: each clip goes once, and the mic closes', async function (assert) {
    const { page, connection, takes } = await setup({
      said: ['The milk was really silky.'],
      speech: (transcriber) =>
        clipSpeechToText({ microphone: clipMic, transcriber }),
    });
    await page.talk();
    await page.stopListening();
    await settled();
    assert.strictEqual(takes.length, 1, 'the clip is a take');
    await page.phase.should.equal('Talk');
    await page.listening.should.equal(false);
    await page.askMe();
    await page.talk();
    await page.stopListening();
    await settled();
    assert.deepEqual(messages(connection), [
      'Ask me.',
      'The milk was really silky.',
    ]);
  });

  test('Next in Talk goes straight to Suggest', async function (assert) {
    const { page, polishes } = await setup();
    await page.next();
    await settled();
    await page.phase.should.equal('Suggest');
    assert.strictEqual(polishes.length, 1);
  });
});
