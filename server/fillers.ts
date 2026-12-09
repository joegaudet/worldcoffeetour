// The Talk phase of the capture takes the fillers out of what Joe said, and only those: the
// suggestion (server/narrate.ts) does the rest. "like" and "so" are often real words, so they stay.

/** Each filler, as a pattern, and the name that the count uses. */
const FILLERS: [RegExp, string][] = [
  [/^you know$/i, 'you know'],
  [/^um+$/i, 'um'],
  [/^uh+m?$/i, 'uh'],
  [/^erm$/i, 'erm'],
  [/^er$/i, 'er'],
  [/^ah+$/i, 'ah'],
  [/^hm+$/i, 'hmm'],
];

// A filler, with a comma before or after it. The word boundaries keep "her", "ahi" and "error".
const FILLER = /(?:,\s*)?\b(you know|um+|uh+m?|erm|er|ah+|hm+)\b(?:\s*,)?/gi;

export interface Cleaned {
  text: string;
  /** How many of each filler came out. */
  removed: Record<string, number>;
}

export function cleanFillers(spoken: string): Cleaned {
  const removed: Record<string, number> = {};
  const text = spoken
    .replace(FILLER, (_match, word: string) => {
      const name = FILLERS.find(([pattern]) => pattern.test(word))?.[1] ?? word;
      removed[name] = (removed[name] ?? 0) + 1;
      return ' ';
    })
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .trim()
    // A sentence starts with a capital, also when its first word was a filler.
    .replace(
      /(^|[.!?]\s+)([a-z])/g,
      (_m, start: string, letter: string) => start + letter.toUpperCase(),
    );
  return { text, removed };
}

/** "Took out um ×3, uh ×2", or nothing. */
export const fillerNote = (removed: Record<string, number>): string => {
  const parts = Object.entries(removed).map(([word, n]) => `${word} ×${n}`);
  return parts.length ? `Took out ${parts.join(', ')}` : '';
};
