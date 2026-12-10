// The polish call to the AI Gateway: AI SDK 7 takes the system prompt as `instructions` only, and
// answers "System messages are not allowed in the prompt or messages fields" to one in `messages`.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: Record<string, unknown>[] = [];
vi.mock('ai', async (importOriginal) => ({
  ...(await importOriginal<typeof import('ai')>()),
  generateText: vi.fn((args: Record<string, unknown>) => {
    calls.push(args);
    return Promise.resolve({
      output: {
        caption: 'c',
        story: 's',
        edits: [],
        tone: { sounds_like_joe: true, notes: [] },
      },
    });
  }),
}));

const { gatewayNarrator } = await import('./narrate');

describe('gatewayNarrator.polish', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('sends the rules as instructions, with the cache, and only the user turn as messages', async () => {
    await gatewayNarrator.polish({
      transcript: 'Um, so the pour over was on point.',
      cafe: { name: 'Pace Coffee' },
      reviews: [
        { title: 'Ojo', caption: 'Good one #worldcoffeetour', story: null },
      ],
    });
    const args = calls[0]!;
    const messages = args['messages'] as { role: string; content: string }[];
    expect(messages.map((m) => m.role)).toEqual(['user']);
    expect(messages[0]!.content).toContain('Good one #worldcoffeetour');
    expect(args['instructions']).toMatchObject({
      role: 'system',
      providerOptions: { anthropic: { cacheControl: { type: 'ephemeral' } } },
    });
    expect(args['model']).toBe('anthropic/claude-haiku-5.5');
  });

  it('sends the direction and the version before it in the user turn', async () => {
    await gatewayNarrator.polish({
      transcript: 'So the pour over was on point.',
      cafe: { name: 'Pace Coffee' },
      reviews: [],
      direction: 'Make it more lively',
      previous: { caption: 'On point', story: 'A corner cafe.' },
    });
    const messages = calls[0]!['messages'] as { content: string }[];
    expect(messages[0]!.content).toContain('Make it more lively');
    expect(messages[0]!.content).toContain('A corner cafe.');
  });

  it("sends the likes of the Ask phase with their ids, as Joe's words", async () => {
    await gatewayNarrator.polish({
      transcript: 'I had an iced latte.',
      cafe: { name: 'Pace Coffee' },
      reviews: [],
      likes: [
        {
          id: 'l1',
          kind: 'dislike',
          text: 'too sweet',
          photoId: 'p-photo-1',
          via: 'tap',
        },
      ],
    });
    const messages = calls[0]!['messages'] as { content: string }[];
    expect(messages[0]!.content).toContain('[l1] dislike: too sweet');
  });
});
