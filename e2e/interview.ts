// A scripted interview for the tests: Claude asks three questions, records each answer of Joe, and
// writes the copy. No model runs. The real Interviewer (server/interviewer.ts) runs the script.
import type { Provider } from '@foreman-ts/core';
import type { ProviderChunk } from '@foreman-ts/protocol';
import { createInterviewer, type Interviewer } from '../server/interviewer';
import type { Narrator } from '../server/narrate';
import type { PostsStore } from '../server/posts-store';

export interface Question {
  question: string;
  why: string;
  options: string[];
}

export interface Script {
  posts: PostsStore;
  questions: Question[];
  narrator: Narrator;
  /** How long Claude works on each step, in ms. */
  delay?: number;
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** What Joe says in a message: its last text. The draft can be before it. */
const textOf = (content: { type: string; text?: string }[]) =>
  content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).at(-1) ??
  '';

export function scriptedInterviewer({
  posts,
  questions,
  narrator,
  delay = 0,
}: Script): Interviewer {
  let calls = 0;
  const call = (name: string, args: object): ProviderChunk[] => [
    {
      type: 'tool-call',
      id: `call-${++calls}`,
      name,
      arguments: args as never,
    },
    { type: 'finish', reason: 'tool-use' },
  ];
  const done: ProviderChunk[] = [
    { type: 'text-delta', text: 'ok' },
    { type: 'finish', reason: 'stop' },
  ];
  const provider: Provider = {
    name: 'script',
    async *stream(request) {
      await wait(delay);
      const draft = JSON.stringify(request.messages[0]);
      const photoId = /Photo ([\w-]+):/.exec(draft)?.[1] ?? null;
      const asked = Number(/Questions asked: (\d)/.exec(draft)?.[1] ?? 0);
      const next = questions[asked];
      const ask = () =>
        next ? call('ask', { ...next, photoId, kind: 'like' }) : done;

      const last = request.messages.at(-1)!;
      if (last.content.at(-1)?.type !== 'tool-result') {
        const said = textOf(last.content);
        yield* /^(Ask me|Next question|One more question)\.$/.test(said)
          ? ask()
          : call('record_like', {
              text: said.replace(/^Like: /, ''),
              kind: 'like',
              photoId,
              via: said.startsWith('Like: ') ? 'tap' : 'said',
            });
        return;
      }
      // The result of a tool: an answer of Joe brings the next question.
      const before = JSON.stringify(request.messages.at(-2));
      yield* before.includes('record_like') ? ask() : done;
    },
  };
  return createInterviewer({
    posts,
    provider,
    narrator,
    secret: 'secret',
    // The smallest picture: the script needs the id of the photo, not the photo.
    readPhoto: () =>
      Promise.resolve({ mediaType: 'image/jpeg', data: '/9j/2Q==' }),
  });
}
