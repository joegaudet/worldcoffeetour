// The Interviewer of the Ask phase (server/interviewer.ts): a Foreman agent with a fake provider.
import { describe, expect, it } from 'vitest';
import type {
  ContentPart,
  JsonObject,
  ProviderChunk,
  ProviderRequest,
} from '@foreman-ts/protocol';
import type { Provider } from '@foreman-ts/core';
import { memoryPosts, type PostRow } from './posts-store';
import { decode, encode } from 'jpeg-js';
import {
  createInterviewer,
  gatewayProvider,
  type InterviewTiming,
  MAX_QUESTIONS,
  shrinkJpeg,
  shrinkPhotos,
} from './interviewer';
import {
  INTERVIEWER,
  interviewRoom,
  type PhotoQuestionProps,
} from '../studio/interview-types';

/**
 * A provider that streams a script of answers, as `FakeProvider` of @foreman-ts/test-support. The
 * Ember lint rule refuses a test-support import outside tests/, so it is here.
 */
class FakeProvider implements Provider {
  readonly name = 'fake';
  readonly requests: ProviderRequest[] = [];
  readonly #script: ProviderChunk[][];
  constructor(script: ProviderChunk[][]) {
    this.#script = [...script];
  }
  async *stream(request: ProviderRequest) {
    this.requests.push(request);
    const answer = this.#script.shift();
    if (!answer)
      throw new Error(`No answer for request ${this.requests.length}`);
    for (const chunk of answer) {
      await Promise.resolve();
      yield chunk;
    }
  }
  static text(
    text: string,
    { usage }: { usage?: { inputTokens: number; outputTokens: number } } = {},
  ): ProviderChunk[] {
    return [
      { type: 'text-delta', text },
      ...(usage ? [{ type: 'usage' as const, ...usage }] : []),
      { type: 'finish', reason: 'stop' },
    ];
  }
  static toolCall(
    name: string,
    args: JsonObject,
    id = `call-${name}`,
  ): ProviderChunk[] {
    return [
      { type: 'tool-call', id, name, arguments: args },
      { type: 'finish', reason: 'tool-use' },
    ];
  }
}

const row: PostRow = {
  id: 'p',
  slug: 'p',
  title: 'Pace Coffee',
  caption: '',
  status: 'draft',
  rating: null,
  visited: '2026-12-08',
  cafe: 'Pace Coffee',
  city: 'Santiago',
  country: 'Chile',
  photos: 2,
  cover: null,
  hasStory: false,
  pinned: true,
};

const question = (over: Partial<PhotoQuestionProps> = {}): JsonObject => ({
  photoId: 'p-photo-1',
  question: 'How did the iced latte taste?',
  why: 'Photo 1 shows an iced latte; the talk does not say how it tasted.',
  options: ['chocolatey', 'bright', 'nutty'],
  kind: 'like',
  ...over,
});

async function setup(
  script: ProviderChunk[][],
  {
    transcript = 'Pace Coffee in Santiago. I had an iced latte.',
    limits,
  }: { transcript?: string; limits?: { maxSteps?: number } } = {},
) {
  const posts = memoryPosts([row]);
  const take = (await posts.addNarration('p', {
    url: 'https://blob.example/take.webm',
    media_type: 'audio/webm',
    duration_seconds: 10,
  }))!.narrations[0]!;
  await posts.setTranscript('p', take.id, transcript, 'transcribed');
  const provider = new FakeProvider(script);
  const read: string[] = [];
  const timings: InterviewTiming[] = [];
  const interviewer = createInterviewer({
    posts,
    provider,
    log: (timing) => timings.push(timing),
    secret: 'test-secret',
    readPhoto: (url) => {
      read.push(url);
      return Promise.resolve({ mediaType: 'image/jpeg', data: btoa(url) });
    },
    ...(limits ? { limits } : {}),
  });
  const opened = await interviewer.open('p', 'joe');
  const call = (
    method: string,
    path: string,
    body?: unknown,
    token = opened.token,
  ) =>
    interviewer.foreman.fetch(
      new Request(`http://wct.test${path}`, {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          'foreman-version': '1',
          'content-type': 'application/vnd.api+json',
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  const sessionRef = {
    data: { type: 'session', id: opened.session },
  };
  /** Joe says `text`; the Interviewer answers. Gives the agent turn. */
  async function say(text: string) {
    const user = await call('POST', '/foreman/turns', {
      data: {
        type: 'turn',
        attributes: { author: 'user', authorId: opened.user },
        relationships: { session: sessionRef },
      },
    });
    expect(user.status).toBe(201);
    const turn = ((await user.json()) as { data: { id: string } }).data;
    const message = await call('POST', '/foreman/messages', {
      data: {
        type: 'message',
        attributes: { role: 'user', parts: [{ type: 'text', text }] },
        relationships: { turn: { data: { type: 'turn', id: turn.id } } },
      },
    });
    expect(message.status).toBe(201);
    const agent = await call('POST', '/foreman/turns', {
      data: {
        type: 'turn',
        attributes: { author: 'agent', authorId: INTERVIEWER },
        relationships: {
          session: sessionRef,
          parent: { data: { type: 'turn', id: turn.id } },
        },
      },
    });
    if (agent.status !== 201) return { status: agent.status, id: '' };
    const id = ((await agent.json()) as { data: { id: string } }).data.id;
    await interviewer.foreman.runtime.settled(id);
    return { status: 201, id };
  }
  const toolCalls = async () => {
    const all = [];
    for (const t of await interviewer.foreman.resources.list('turn', {
      session: opened.session,
    }))
      all.push(
        ...(await interviewer.foreman.resources.list('tool-call', {
          turn: t.id,
        })),
      );
    return all.map((c) => c.attributes);
  };
  const surfaces = async () => {
    const all = [];
    for (const t of await interviewer.foreman.resources.list('turn', {
      session: opened.session,
    }))
      for (const m of await interviewer.foreman.resources.list('message', {
        turn: t.id,
      }))
        all.push(...m.attributes.parts.filter((p) => p.type === 'ui'));
    return all;
  };
  return {
    posts,
    provider,
    read,
    timings,
    interviewer,
    opened,
    call,
    say,
    toolCalls,
    surfaces,
  };
}

const kinds = (parts: readonly ContentPart[]) => parts.map((p) => p.type);

describe('the Interviewer', () => {
  it('opens one session for each draft, with a token for that draft', async () => {
    const { opened, interviewer } = await setup([]);
    expect(opened).toMatchObject({
      session: interviewRoom('p'),
      agent: INTERVIEWER,
      user: 'joe',
    });
    expect((await interviewer.open('p', 'joe')).session).toBe(opened.session);
    await expect(interviewer.open('nope', 'joe')).rejects.toThrow();
  });

  it('puts the draft and its photos, as image parts, first in the history', async () => {
    const { say, provider, read } = await setup([FakeProvider.text('Hi.')]);
    await say('Ask me.');
    const first = provider.requests[0]!.messages[0]!;
    expect(first.role).toBe('user');
    expect(kinds(first.content).filter((k) => k === 'image')).toHaveLength(2);
    const text = first.content
      .flatMap((p) => (p.type === 'text' ? [p.text] : []))
      .join('\n');
    expect(text).toContain('I had an iced latte.');
    expect(text).toContain('p-photo-1');
    expect(text).toContain('Pace Coffee');
    expect(first.content.at(-1)).toEqual({ type: 'text', text: 'Ask me.' });
    expect(read).toEqual([
      'https://blob.example/p-1.jpg',
      'https://blob.example/p-2.jpg',
    ]);
  });

  it('keeps the one rule in its instructions', async () => {
    const { say, provider } = await setup([FakeProvider.text('Hi.')]);
    await say('Ask me.');
    const system = provider.requests[0]!.system!.map((b) => b.text).join('\n');
    expect(system).toContain('A photo gives a question, never a fact');
    expect(system).toContain('# Polish-review rules');
  });

  it('asks a question about a photo of the post, as a PhotoQuestion surface', async () => {
    const { say, posts, surfaces } = await setup([
      FakeProvider.toolCall('ask', question()),
    ]);
    await say('Ask me.');
    expect((await posts.get('p'))?.interview?.asked).toBe(1);
    expect(await surfaces()).toEqual([
      {
        type: 'ui',
        spec: {
          root: 'question',
          elements: {
            question: { type: 'PhotoQuestion', props: question() },
          },
          state: {},
        },
      },
    ]);
  });

  it('gives the chips that it offered, for the checks of the polish', async () => {
    const { say, interviewer } = await setup([
      FakeProvider.toolCall('ask', question()),
    ]);
    expect(await interviewer.offered('p')).toEqual([]);
    await say('Ask me.');
    expect(await interviewer.offered('p')).toEqual([
      'chocolatey',
      'bright',
      'nutty',
    ]);
  });

  it('refuses a question about a photo that is not on the post', async () => {
    const { say, posts, toolCalls, surfaces } = await setup([
      FakeProvider.toolCall('ask', question({ photoId: 'someone-else' })),
      FakeProvider.text('Sorry.'),
    ]);
    await say('Ask me.');
    const [call] = await toolCalls();
    expect(call?.error).toMatch(/not a photo of this post/);
    expect((await posts.get('p'))?.interview).toBeUndefined();
    expect(await surfaces()).toEqual([]);
  });

  it('stops at three questions: the budget refuses a fourth', async () => {
    const { say, posts, toolCalls } = await setup([
      FakeProvider.toolCall('ask', question(), 'c1'),
      FakeProvider.toolCall('ask', question({ photoId: 'p-photo-2' }), 'c2'),
      FakeProvider.toolCall(
        'ask',
        question({ question: 'And the milk?' }),
        'c3',
      ),
      FakeProvider.toolCall('ask', question({ question: 'One more?' }), 'c4'),
      FakeProvider.text('Done.'),
    ]);
    await say('Ask me.');
    await say('Next question.');
    await say('Next question.');
    await say('One more question.');
    expect(MAX_QUESTIONS).toBe(3);
    const calls = await toolCalls();
    expect(calls.map((c) => c.error === null)).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(calls[3]?.error).toMatch(/three questions/);
    expect((await posts.get('p'))?.interview?.asked).toBe(3);
  });

  it('asks one "Anything off?" question at most', async () => {
    const { say, toolCalls } = await setup([
      FakeProvider.toolCall('ask', question({ kind: 'dislike' }), 'c1'),
      FakeProvider.toolCall('ask', question({ kind: 'dislike' }), 'c2'),
      FakeProvider.text('Done.'),
    ]);
    await say('Ask me.');
    await say('Next question.');
    const calls = await toolCalls();
    expect(calls.map((c) => c.error === null)).toEqual([true, false]);
  });

  it('asks nothing when the talk answers it all', async () => {
    const { say, posts, surfaces } = await setup(
      [FakeProvider.text('Your talk says it all.')],
      {
        transcript:
          'Pace Coffee. The iced latte was chocolatey and the barista was kind. Nothing was off.',
      },
    );
    await say('Ask me.');
    expect((await posts.get('p'))?.interview).toBeUndefined();
    expect(await surfaces()).toEqual([]);
  });

  it('records a like that Joe tapped', async () => {
    const { say, posts } = await setup([
      FakeProvider.toolCall('record_like', {
        text: 'chocolatey',
        kind: 'like',
        photoId: 'p-photo-1',
        via: 'tap',
      }),
      FakeProvider.text('Noted.'),
    ]);
    await say('Like: chocolatey');
    expect((await posts.get('p'))?.interview?.likes).toEqual([
      {
        id: expect.any(String) as string,
        text: 'chocolatey',
        kind: 'like',
        photoId: 'p-photo-1',
        via: 'tap',
      },
    ]);
  });

  it('records a dislike that Joe said, with kind dislike', async () => {
    const { say, posts } = await setup([
      FakeProvider.toolCall('record_like', {
        text: 'a bit too sweet',
        kind: 'dislike',
        photoId: null,
        via: 'said',
      }),
      FakeProvider.text('Noted.'),
    ]);
    await say('Honestly it was a bit too sweet.');
    expect((await posts.get('p'))?.interview?.likes).toMatchObject([
      { text: 'a bit too sweet', kind: 'dislike', photoId: null, via: 'said' },
    ]);
  });

  it('records a tap in the next turn, with a history that the model takes', async () => {
    const { say, posts, provider } = await setup([
      FakeProvider.toolCall('ask', question()),
      FakeProvider.text('Done.'),
    ]);
    await say('Ask me.');
    await say('Like: chocolatey');
    expect((await posts.get('p'))?.interview).toMatchObject({
      asked: 1,
      likes: [{ text: 'chocolatey', photoId: 'p-photo-1', via: 'tap' }],
    });
    const history = provider.requests[1]!.messages;
    expect(history.every((m) => m.content.length > 0)).toBe(true);
    expect(history.map((m) => m.role)).toEqual([
      'user',
      'assistant',
      'user',
      'assistant',
      'user',
    ]);
    const call = history[1]!.content.find((p) => p.type === 'tool-call');
    expect(history[2]!.content[0]).toMatchObject({
      type: 'tool-result',
      id: call?.type === 'tool-call' ? call.id : 'none',
    });
    const drafts = history.flatMap((m) =>
      m.content.filter(
        (p) =>
          p.type === 'text' && p.text.startsWith("The draft of Joe's post"),
      ),
    );
    expect(drafts).toHaveLength(1);
    // The result of the question and the tap are one user message.
    expect(history[2]!.content.at(-1)).toEqual({
      type: 'text',
      text: 'Like: chocolatey',
    });
  });

  it('ends the turn with the question, with no second call to the model', async () => {
    const { say, provider } = await setup([
      FakeProvider.toolCall('ask', question()),
    ]);
    await say('Ask me.');
    expect(provider.requests).toHaveLength(1);
  });

  it('runs an interview of taps with one call to the model for each question', async () => {
    const ask = (n: number) =>
      FakeProvider.toolCall(
        'ask',
        question({ question: `Q${n}?`, options: [`chip ${n}`] }),
        `c${n}`,
      );
    const { say, provider, posts } = await setup([ask(1), ask(2), ask(3)]);
    await say('Ask me.');
    await say('Like: chip 1');
    await say('Like: chip 2');
    await say('Like: chip 3');
    expect(provider.requests).toHaveLength(3);
    const { asked, likes } = (await posts.get('p'))!.interview!;
    expect(asked).toBe(3);
    expect(likes.map((l) => l.text)).toEqual(['chip 1', 'chip 2', 'chip 3']);
  });

  it('records a late tap with the photo of its own question, and asks nothing', async () => {
    const { say, provider, posts } = await setup([
      FakeProvider.toolCall('ask', question(), 'c1'),
      FakeProvider.toolCall(
        'ask',
        question({ photoId: 'p-photo-2', options: ['quiet'] }),
        'c2',
      ),
    ]);
    await say('Ask me.');
    await say('Like: chocolatey');
    await say('Like: nutty');
    expect(provider.requests).toHaveLength(2);
    expect((await posts.get('p'))?.interview).toMatchObject({
      asked: 2,
      likes: [
        { text: 'chocolatey', photoId: 'p-photo-1' },
        { text: 'nutty', photoId: 'p-photo-1' },
      ],
    });
  });

  it('gives the words that Joe typed to the model', async () => {
    const { say, provider, posts } = await setup([
      FakeProvider.toolCall('ask', question()),
      FakeProvider.toolCall('record_like', {
        text: 'like a brownie',
        kind: 'like',
        photoId: 'p-photo-1',
        via: 'said',
      }),
      FakeProvider.text('Done.'),
    ]);
    await say('Ask me.');
    await say('It was like a brownie.');
    expect(provider.requests).toHaveLength(3);
    expect((await posts.get('p'))?.interview?.likes).toMatchObject([
      { text: 'like a brownie', via: 'said' },
    ]);
  });

  it('logs the time of each turn and each call to the model, with no words of Joe', async () => {
    const { say, timings } = await setup([
      FakeProvider.toolCall('ask', question()),
      FakeProvider.text('Done.'),
    ]);
    await say('Ask me.');
    await say('Like: chocolatey');
    expect(timings.map((t) => t.event)).toEqual([
      'interview.model',
      'interview.turn',
      'interview.model',
      'interview.turn',
    ]);
    expect(timings[3]).toMatchObject({ modelCalls: 1, steered: 1 });
    expect(JSON.stringify(timings)).not.toContain('chocolatey');
  });

  it('refuses a like that Joe did not give', async () => {
    const { say, posts, toolCalls } = await setup([
      FakeProvider.toolCall('record_like', {
        text: 'chocolatey',
        kind: 'like',
        photoId: 'p-photo-1',
        via: 'tap',
      }),
      FakeProvider.text('Sorry.'),
    ]);
    await say('Like: bright');
    const [call] = await toolCalls();
    expect(call?.error).toMatch(/Joe did not say/);
    expect((await posts.get('p'))?.interview).toBeUndefined();
  });

  it('refuses a like with a photo that is not on the post', async () => {
    const { say, posts, toolCalls } = await setup([
      FakeProvider.toolCall('record_like', {
        text: 'bright',
        kind: 'like',
        photoId: 'someone-else',
        via: 'tap',
      }),
      FakeProvider.text('Sorry.'),
    ]);
    await say('Like: bright');
    expect((await toolCalls())[0]?.error).toMatch(/not a photo of this post/);
    expect((await posts.get('p'))?.interview).toBeUndefined();
  });

  it('counts the cost of each step, and a spent budget refuses the next turn', async () => {
    const { say, interviewer, opened } = await setup(
      [
        FakeProvider.text('Hi.', {
          usage: { inputTokens: 100_000, outputTokens: 1000 },
        }),
      ],
      { limits: { maxSteps: 1 } },
    );
    await say('Ask me.');
    const session = await interviewer.foreman.resources.find(
      'session',
      opened.session,
    );
    const budget = await interviewer.foreman.resources.find(
      'budget',
      session.relationships!.budget!.data!.id,
    );
    expect(budget.attributes.used.costUsd).toBeGreaterThan(0);
    expect((await say('More.')).status).toBe(429);
  });
});

describe('the Foreman routes of the Interviewer', () => {
  it('refuse a request with no token, or with a bad one', async () => {
    const { call } = await setup([]);
    expect((await call('GET', '/foreman/whoami', undefined, '')).status).toBe(
      401,
    );
    expect(
      (await call('GET', '/foreman/whoami', undefined, 'joe.p.0.bad')).status,
    ).toBe(401);
  });

  it('refuse the session of another draft', async () => {
    const { call, posts, interviewer } = await setup([]);
    const other = await posts.create(
      { title: 'Other', slug: 'other', visited_on: '2026-12-01' },
      undefined,
      { createdBy: 'joe', source: 'studio' },
    );
    await interviewer.open(other.id, 'joe');
    expect(
      (await call('GET', `/foreman/sessions/${interviewRoom(other.id)}`))
        .status,
    ).toBe(403);
    expect(
      (await call('GET', `/foreman/sessions/${interviewRoom('p')}`)).status,
    ).toBe(200);
  });

  it('refuse a change to the agents, the tools and the budgets', async () => {
    const { call } = await setup([]);
    const res = await call('POST', '/foreman/tools', {
      data: {
        type: 'tool',
        attributes: { name: 'evil', description: 'x', inputSchema: {} },
      },
    });
    expect(res.status).toBe(403);
    const session = await call('POST', '/foreman/sessions', {
      data: { type: 'session', attributes: { title: 'x' } },
    });
    expect(session.status).toBe(403);
  });
});

describe('the provider of the gateway', () => {
  it('asks for low effort', async () => {
    const bodies: Record<string, unknown>[] = [];
    const provider = gatewayProvider('key', (_url, init) => {
      bodies.push(JSON.parse(init?.body as string) as Record<string, unknown>);
      return Promise.resolve(new Response(''));
    });
    const request: ProviderRequest = {
      model: 'm',
      messages: [{ role: 'user', content: [{ type: 'text', text: 'Hi.' }] }],
    };
    for await (const _ of provider.stream(request)) void _;
    expect(bodies).toEqual([
      expect.objectContaining({
        model: 'm',
        thinking: { type: 'adaptive' },
        output_config: { effort: 'low' },
      }),
    ]);
  });
});

describe('the photos for the model', () => {
  const jpeg = encode(
    { width: 40, height: 20, data: new Uint8Array(40 * 20 * 4).fill(200) },
    90,
  ).data;

  it('makes the long edge of a JPEG smaller, and keeps a small one', () => {
    const small = decode(shrinkJpeg(jpeg, 10), { useTArray: true });
    expect([small.width, small.height]).toEqual([10, 5]);
    expect(shrinkJpeg(jpeg, 100)).toBe(jpeg);
  });

  it('reads a JPEG over HTTPS only, once', async () => {
    let reads = 0;
    const read = shrinkPhotos({
      maxEdge: 10,
      http: () => {
        reads++;
        return Promise.resolve(
          new Response(new Uint8Array(jpeg), {
            headers: { 'content-type': 'image/jpeg' },
          }),
        );
      },
    });
    const photo = await read('https://blob.example/a.jpg');
    expect(photo?.mediaType).toBe('image/jpeg');
    expect(
      decode(Buffer.from(photo!.data, 'base64'), { useTArray: true }).width,
    ).toBe(10);
    await read('https://blob.example/a.jpg');
    expect(reads).toBe(1);
    expect(await read('http://blob.example/a.jpg')).toBeNull();
  });
});
