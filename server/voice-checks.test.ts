import { describe, expect, it } from 'vitest';
import { checkVoice, keepRevertible } from './voice-checks';

const ok = (caption: string) =>
  checkVoice({ caption, story: '' }).filter((c) => !c.ok);

describe('checkVoice', () => {
  it('passes a caption in the house style', () => {
    expect(
      ok('The pour over was on point @pacecoffeecl #worldcoffeetour'),
    ).toEqual([]);
  });

  it('needs exactly one #worldcoffeetour', () => {
    expect(ok('Good spro').map((c) => c.rule)).toEqual(['tag']);
    expect(
      ok('Good spro #worldcoffeetour #worldcoffeetour').map((c) => c.rule),
    ).toEqual(['tag']);
  });

  it('refuses the words that Claude adds', () => {
    const failed = ok('A hidden gem, nestled in Condesa #worldcoffeetour');
    expect(failed.map((c) => c.rule)).toEqual(['never-add']);
    expect(failed[0]!.detail).toContain('hidden gem');
    expect(failed[0]!.detail).toContain('nestled');
  });

  it('allows one exclamation mark and no emoji', () => {
    expect(ok('Dope! #worldcoffeetour')).toEqual([]);
    expect(ok('Dope! So dope! #worldcoffeetour').map((c) => c.rule)).toEqual([
      'exclamation',
    ]);
    expect(ok('Dope ☕️ #worldcoffeetour').map((c) => c.rule)).toEqual([
      'emoji',
    ]);
  });

  it('refuses a caption longer than Instagram takes', () => {
    expect(
      ok(`${'a'.repeat(2200)} #worldcoffeetour`).map((c) => c.rule),
    ).toEqual(['length']);
  });

  it('checks the story for the same words, not for the tag', () => {
    const failed = checkVoice({
      caption: 'Good #worldcoffeetour',
      story: 'A vibrant room.',
    }).filter((c) => !c.ok);
    expect(failed.map((c) => c.rule)).toEqual(['never-add']);
  });
});

describe('keepRevertible', () => {
  it('keeps an edit whose after text is in the result once', () => {
    const edits = [
      {
        kind: 'speech',
        before: 'Um, so this',
        after: 'This',
        reason: 'filler',
      },
      { kind: 'spelling', before: 'cofee', after: 'coffee', reason: 'typo' },
    ];
    const kept = keepRevertible(edits, 'This coffee and this coffee', '');
    expect(kept.map((e) => e.revertible)).toEqual([true, false]);
  });
});
