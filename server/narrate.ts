// The narration of a capture: speech to text, then Claude removes the fillers and polishes the
// text with Joe's voice rules (voice/). Both go through the Vercel AI Gateway: on Vercel the
// deployment's OIDC token signs the calls, so the server keeps no provider key.
import { gateway, generateText, jsonSchema, Output, transcribe } from 'ai';
import polishRules from '../voice/polish-review.md?raw';
import styleGuide from '../voice/style-guide.md?raw';
import voiceSamples from '../voice/voice-samples.md?raw';
import type { Edit } from './voice-checks';
import type { Review } from './posts-store';
import type { Like } from '../studio/interview-types';

export interface PolishInput {
  /** The transcripts of the takes, in order, as one text. */
  transcript: string;
  cafe: {
    name: string;
    instagram?: string;
    neighbourhood?: string;
    city?: string;
  };
  /** Joe's published reviews, the newest first: the voice that the result must match. */
  reviews: Review[];
  /** What Joe wants changed ("make it more lively"), in the Direct phase. */
  direction?: string;
  /** The version that the direction changes. */
  previous?: { caption: string; story: string };
  /** What Joe confirmed in the Ask phase (a tap or his words): his words too. */
  likes?: Like[];
}

export interface PolishResult {
  caption: string;
  story: string;
  edits: Edit[];
  tone: { sounds_like_joe: boolean; notes: string[] };
}

export interface Narrator {
  transcribe: (url: string, mediaType: string) => Promise<string>;
  polish: (input: PolishInput) => Promise<PolishResult>;
}

// The polish uses Claude Haiku 5.5 (Joe's choice, 2026-12-09): fast, and a better writer than
// the free Qwen 3.7 Flash, which took about 45 s. The rules in the instructions are cached, so a
// polish costs about a tenth of a cent. It needs gateway credit: the free tier has no Claude.
// The speech to text is Microsoft's, at about $0.10 an hour of audio.
export const MODEL = 'anthropic/claude-haiku-5.5';
const SPEECH = 'microsoft/mai-transcribe-2.5';

const INSTRUCTIONS = `You polish a spoken narration of a cafe visit into a World Coffee Tour post.
Joe said these words. The result must still sound like Joe.

Do these steps in order:
1. Speech (edit kind "speech"): remove fillers ("um", "uh", "ahh", "er", "you know"), false
   starts and words said twice by mistake. Decide from the context: "like" and "so" are often
   real words ("I like the cortado"). Keep them then. Change no other word in this step.
2. Polish: apply the polish-review rules below to the result of step 1 (kinds "spelling",
   "tag", "handle", "place"). Use the @handle and the place only from the cafe record.
3. Write the caption (near Joe's normal length) and the story (two to five short paragraphs
   of his words). Both use only what Joe said, what he confirmed in the Ask phase and the cafe
   record. Add no fact, no taste, no person and no opinion. A dislike is his opinion too: say
   it plainly, as he would.
4. Tone: read the result next to Joe's published reviews (the newest first) and the voice
   samples. Match how he writes in them: the length, the asides, the words he uses. Say if it
   sounds like Joe, and give short notes on what does not.

Each edit: "before" is the text as Joe said it, "after" is the text in the result. Its
"source" is "talk" and its "likeId" is null. For each sentence that uses a thing that Joe
confirmed in the Ask phase, add one edit of kind "ask": "before" is empty, "after" is the
words in the result, "source" is "ask" and "likeId" is the id of that thing. Give each
edit enough of the words around it that its "after" text is in the caption or the story only
once, so that Joe can reject the edit. A speech edit is never an empty "after": include the
next word.

When the user turn has a direction from Joe, change the previous version as he says. The
direction changes how it reads, not the facts: still add no fact, taste, person or opinion
that he did not say.`;

const SCHEMA = jsonSchema<PolishResult>({
  type: 'object',
  additionalProperties: false,
  required: ['caption', 'story', 'edits', 'tone'],
  properties: {
    caption: { type: 'string' },
    story: { type: 'string' },
    edits: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'before', 'after', 'reason', 'source', 'likeId'],
        properties: {
          kind: {
            type: 'string',
            enum: ['speech', 'spelling', 'tag', 'handle', 'place', 'ask'],
          },
          before: { type: 'string' },
          after: { type: 'string' },
          reason: { type: 'string' },
          source: { type: 'string', enum: ['talk', 'ask'] },
          likeId: { type: ['string', 'null'] },
        },
      },
    },
    tone: {
      type: 'object',
      additionalProperties: false,
      required: ['sounds_like_joe', 'notes'],
      properties: {
        sounds_like_joe: { type: 'boolean' },
        notes: { type: 'array', items: { type: 'string' } },
      },
    },
  },
});

// The start of a story is enough to hear the voice, and a shorter prompt is a faster answer.
const clip = (story: string) =>
  story.length > 600 ? `${story.slice(0, 600).trimEnd()}…` : story;

export const gatewayNarrator: Narrator = {
  async transcribe(url) {
    const { text } = await transcribe({
      model: gateway.transcriptionModel(SPEECH),
      audio: new URL(url),
    });
    return text;
  },
  async polish({ transcript, cafe, reviews, direction, previous, likes = [] }) {
    const asked = likes.length
      ? `\n\nWhat Joe confirmed in the Ask phase (his words too; use each one only as he gave it):\n${likes
          .map((l) => `- [${l.id}] ${l.kind}: ${l.text}`)
          .join('\n')}`
      : '';
    const directed = direction
      ? `\n\nThe previous version:\nCaption: ${previous?.caption ?? ''}\nStory: ${previous?.story ?? ''}\n\nJoe's direction for the next version:\n${direction}`
      : '';
    const { output } = await generateText({
      model: MODEL,
      output: Output.object({ schema: SCHEMA }),
      // AI SDK 7 takes the system prompt here only. The rules do not change between calls: the
      // cache keeps them.
      instructions: {
        role: 'system',
        content: `${INSTRUCTIONS}\n\n# Polish-review rules\n\n${polishRules}\n\n# Style guide\n\n${styleGuide}\n\n# Voice samples\n\n${voiceSamples}`,
        providerOptions: {
          anthropic: { cacheControl: { type: 'ephemeral' } },
        },
      },
      messages: [
        {
          role: 'user',
          content: `Joe's published reviews, the newest first (match this voice):\n${reviews
            .map(
              (r) =>
                `## ${r.title}\n${r.caption}${r.story ? `\n\n${clip(r.story)}` : ''}`,
            )
            .join(
              '\n\n',
            )}\n\nThe cafe record:\n${JSON.stringify(cafe)}\n\nThe narration, as Joe said it:\n${transcript}${asked}${directed}`,
        },
      ],
    });
    return output;
  },
};
