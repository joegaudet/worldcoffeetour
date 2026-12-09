// The filler cleaner of the Talk phase: it takes out only the fillers, and counts them.
import { describe, expect, it } from 'vitest';
import { cleanFillers, fillerNote } from './fillers';

describe('cleanFillers', () => {
  it('takes out um, uh and you know with their commas, and starts the sentence again', () => {
    expect(
      cleanFillers(
        'Um, so this place is, uh, right on the corner, you know. Uh the pour over was on point.',
      ),
    ).toEqual({
      text: 'So this place is right on the corner. The pour over was on point.',
      removed: { um: 1, uh: 2, 'you know': 1 },
    });
  });

  it('keeps the words that only look like a filler', () => {
    expect(
      cleanFillers('I like her ahi bowl, and the error was mine.').text,
    ).toBe('I like her ahi bowl, and the error was mine.');
  });

  it('counts umm and ahh with um and ah', () => {
    expect(cleanFillers('Umm umm ahh nice.')).toEqual({
      text: 'Nice.',
      removed: { um: 2, ah: 1 },
    });
  });

  it('says what came out', () => {
    expect(fillerNote({ um: 3, uh: 2, 'you know': 2 })).toBe(
      'Took out um ×3, uh ×2, you know ×2',
    );
    expect(fillerNote({})).toBe('');
  });
});
