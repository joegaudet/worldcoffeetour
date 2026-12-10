// The fixed checks of the voice rules (voice/polish-review.md, step 3). They run on the server
// after Claude polishes a narration, so a rule holds even when the model forgets it.
import type { CopySource, Like } from '../studio/interview-types';

/** The words that Claude adds and Joe does not write ("Never add" in the polish-review rules). */
const NEVER_ADD: [string, RegExp][] = [
  ['nestled', /\bnestled\b/i],
  ['hidden gem', /\bhidden gem/i],
  ['must-visit', /\bmust[- ]visit\b/i],
  ['elevate', /\belevat(e|es|ed|ing)\b/i],
  ['vibrant', /\bvibrant\b/i],
  ['boasts', /\bboast(s|ed|ing)?\b/i],
  ['a testament to', /\ba testament to\b/i],
  ['not just X but Y', /\bnot just\b[^.]{1,60}\bbut\b/i],
];

/** The caption limit of Instagram. */
export const CAPTION_MAX = 2200;

export interface Check {
  rule:
    'tag' | 'never-add' | 'exclamation' | 'emoji' | 'length' | 'dash' | 'ask';
  ok: boolean;
  detail: string;
}

export function checkVoice({
  caption,
  story,
  source,
}: {
  caption: string;
  story: string;
  /** The words that Joe said. An em dash is allowed only when he typed or said one. */
  source?: string;
}): Check[] {
  const all = `${caption}\n${story}`;
  const tags = (caption.match(/#worldcoffeetour\b/gi) ?? []).length;
  const added = NEVER_ADD.filter(([, re]) => re.test(all)).map(([w]) => w);
  const bangs = (caption.match(/!/g) ?? []).length;
  return [
    {
      rule: 'tag',
      ok: tags === 1,
      detail: `${tags} #worldcoffeetour (one is right)`,
    },
    {
      rule: 'never-add',
      ok: added.length === 0,
      detail: added.length ? `Words to remove: ${added.join(', ')}` : 'None',
    },
    {
      rule: 'exclamation',
      ok: bangs <= 1,
      detail: `${bangs} exclamation marks (one at most)`,
    },
    {
      rule: 'emoji',
      ok: !/\p{Extended_Pictographic}/u.test(all),
      detail: 'No emoji',
    },
    {
      rule: 'length',
      ok: caption.length <= CAPTION_MAX,
      detail: `${caption.length} / ${CAPTION_MAX} characters (your median is 106)`,
    },
    ...(source !== undefined && !source.includes('—')
      ? [
          {
            rule: 'dash' as const,
            ok: !all.includes('—'),
            detail: 'No em dash that you did not say',
          },
        ]
      : []),
  ];
}

export interface Edit {
  kind: string;
  before: string;
  after: string;
  reason: string;
  /** Where the line came from (the marks of the Suggest screen). The model gives source and likeId. */
  source?: CopySource['source'];
  likeId?: string | null;
  photoId?: string | null;
}

/**
 * Marks where each edit came from. An `ask` edit keeps its like and gets the photo of that like
 * (the server sets it, not the model); each other edit comes from the talk.
 */
export function markSources(edits: Edit[], likes: Like[]): Edit[] {
  return edits.map(({ kind, before, after, reason, source, likeId }) =>
    source === 'ask'
      ? {
          kind,
          before,
          after,
          reason,
          source,
          likeId: likeId ?? null,
          photoId: likes.find((l) => l.id === likeId)?.photoId ?? null,
        }
      : { kind, before, after, reason, source: 'talk' },
  );
}

/** A word or words of a chip, as a whole word in any case. */
const asWord = (text: string) =>
  new RegExp(
    `(?<![\\p{L}\\p{N}])${text.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`,
    'iu',
  );

/**
 * The rule of the Ask phase: a photo gives a question, never a fact. Each `ask` edit must name a
 * like that Joe confirmed, and the copy must not use the words of a chip that he did not tap or
 * say (`offered` are the chips of the questions).
 */
export function checkAsk({
  caption,
  story,
  transcript,
  likes,
  offered,
  edits,
}: {
  caption: string;
  story: string;
  transcript: string;
  likes: Like[];
  offered: string[];
  edits: Edit[];
}): Check {
  const copy = `${caption}\n${story}`;
  const said = [transcript, ...likes.map((l) => l.text)].join('\n');
  const untapped = [...new Set(offered)].filter(
    (chip) =>
      chip.trim() && asWord(chip).test(copy) && !asWord(chip).test(said),
  );
  const unknown = edits.filter(
    (e) => e.source === 'ask' && !likes.some((l) => l.id === e.likeId),
  );
  return {
    rule: 'ask',
    ok: untapped.length === 0 && unknown.length === 0,
    detail: untapped.length
      ? `Words of a chip that you did not tap: ${untapped.join(', ')}`
      : unknown.length
        ? `${unknown.length} line(s) from an answer that you did not give`
        : 'Only your answers',
  };
}

/**
 * Marks each edit that Joe can reject: its `after` text is in the result exactly once, so the
 * studio can put `before` back in its place.
 */
export function keepRevertible(edits: Edit[], caption: string, story: string) {
  const all = `${caption}\n${story}`;
  return edits.map((e) => ({
    ...e,
    revertible: e.after !== '' && all.split(e.after).length === 2,
  }));
}
