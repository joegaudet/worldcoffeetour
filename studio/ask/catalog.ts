// The WCT Marquetry catalog of the Ask phase: the question cards that the Interviewer shows.
// This file has no Ember code, so the server can read the catalog and `questionSpec` too.
import { Validator } from '@cfworker/json-schema';
import type { Schema } from '@cfworker/json-schema';
import { defineCatalog } from '@ember-marquetry/core';
import type { Spec, StandardSchema } from '@ember-marquetry/core';
import type { CopySource, Like, PhotoQuestionProps } from '../interview-types';

/** A Standard Schema from a JSON Schema, so the catalog needs no schema library. */
function fromJson<T>(schema: Schema): {
  props: StandardSchema<T>;
  jsonSchema: Schema;
} {
  const validator = new Validator(schema, '2020-12');
  return {
    jsonSchema: schema,
    props: {
      '~standard': {
        version: 1,
        vendor: 'worldcoffeetour',
        validate: (value) => {
          const { valid, errors } = validator.validate(value);
          return valid
            ? { value: value as T }
            : { issues: errors.map((e) => ({ message: e.error })) };
        },
      },
    },
  };
}

const text: Schema = { type: 'string', minLength: 1 };
const kind: Schema = { enum: ['like', 'dislike'] };
const photoId: Schema = { type: ['string', 'null'] };

/** The props of `LikeChips`: the chips of one question. Joe can tap more than one. */
export interface LikeChipsProps {
  options: string[];
  photoId: string | null;
  kind: Like['kind'];
}

/** One line of the copy, and where it came from. */
export interface CopyMark {
  text: string;
  source: CopySource;
}

/** The props of `CopyDraft`: the caption, the story, and the marks of the lines. */
export interface CopyDraftProps {
  caption: string;
  story: string;
  marks: CopyMark[];
}

/** What a chip tap gives to the `like` action, as the detail of the event. */
export type LikeDetail = Pick<Like, 'text' | 'photoId' | 'kind'>;

export const askCatalog = defineCatalog({
  components: {
    PhotoQuestion: {
      description:
        'One question about one photo of the post, with chips of things that Joe may have liked. The photo is an id of a photo of the post, never a URL.',
      ...fromJson<PhotoQuestionProps>({
        type: 'object',
        additionalProperties: false,
        required: ['photoId', 'question', 'why', 'options', 'kind'],
        properties: {
          photoId: text,
          question: text,
          why: { type: 'string' },
          options: { type: 'array', items: text, maxItems: 6 },
          kind,
        },
      }),
      events: ['like'],
    },
    LikeChips: {
      description: 'The chips of a question. Joe can tap more than one.',
      ...fromJson<LikeChipsProps>({
        type: 'object',
        additionalProperties: false,
        required: ['options', 'photoId', 'kind'],
        properties: {
          options: { type: 'array', items: text, maxItems: 6 },
          photoId,
          kind,
        },
      }),
      events: ['like'],
    },
    CopyDraft: {
      description:
        'The caption and the story, with the lines that came from an answer of Joe.',
      ...fromJson<CopyDraftProps>({
        type: 'object',
        additionalProperties: false,
        required: ['caption', 'story', 'marks'],
        properties: {
          caption: { type: 'string' },
          story: { type: 'string' },
          marks: {
            type: 'array',
            items: {
              type: 'object',
              required: ['text', 'source'],
              properties: {
                text,
                source: {
                  type: 'object',
                  required: ['source'],
                  properties: {
                    source: { enum: ['talk', 'ask'] },
                    likeId: { type: 'string' },
                    photoId,
                  },
                },
              },
            },
          },
        },
      }),
      events: ['drop'],
    },
  },
  actions: {
    like: {
      description:
        'Joe tapped a chip. The studio sends it to the Interviewer as his answer.',
    },
    drop: { description: 'Joe dropped a line that came from an answer.' },
  },
});

/** The spec of one question: what the `ask` tool shows. A chip tap starts the `like` action. */
export const questionSpec = (props: PhotoQuestionProps): Spec => ({
  root: 'question',
  elements: {
    question: {
      type: 'PhotoQuestion',
      props: { ...props },
      on: { like: { action: 'like' } },
    },
  },
  state: {},
});
