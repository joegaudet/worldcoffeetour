// The polish with the answers of the Ask phase (F5): a recorded like counts as Joe's words, and
// each line that comes from a like carries its mark (CopySource).
import { describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { createStudioApi } from './studio-api';
import './studio-auth';
import { memoryPosts } from './posts-store';
import type { Narrator, PolishResult } from './narrate';
import type { Like } from '../studio/interview-types';

const like = (over: Partial<Like> = {}): Like => ({
  id: 'l1',
  kind: 'like',
  text: 'chocolatey',
  photoId: 'p-photo-1',
  via: 'tap',
  ...over,
});

async function setup(
  result: Partial<PolishResult>,
  { likes = [like()], offered = [] as string[] } = {},
) {
  const posts = memoryPosts([
    {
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
    },
  ]);
  const take = (await posts.addNarration('p', {
    url: 'https://blob.example/take.webm',
    media_type: 'audio/webm',
    duration_seconds: 5,
  }))!.narrations[0]!;
  await posts.setTranscript(
    'p',
    take.id,
    'I had an iced latte.',
    'transcribed',
  );
  for (const l of likes) await posts.addLike('p', l);
  const narrator: Narrator = {
    transcribe: () => Promise.resolve(''),
    polish: vi.fn(() =>
      Promise.resolve({
        caption: 'A chocolatey iced latte. #worldcoffeetour',
        story: 'At Pace.',
        edits: [],
        tone: { sounds_like_joe: true, notes: [] },
        ...result,
      }),
    ),
  };
  const interviewer = {
    open: () => Promise.reject(new Error('not in this test')),
    offered: vi.fn(() => Promise.resolve(offered)),
  };
  const app = new Hono()
    .use(async (c, next) => {
      c.set('principal', {
        id: 'joe',
        kind: 'user',
        roles: ['owner'],
        attributes: {},
      });
      c.set('user', null);
      await next();
    })
    .route('/', createStudioApi({ posts, narrator, interviewer }));
  const polish = async (body: unknown = {}) => {
    const res = await app.request('/posts/p/polish', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    return {
      status: res.status,
      out: (await res.json()) as {
        edits: Record<string, unknown>[];
        checks: { rule: string; ok: boolean; detail: string }[];
      },
    };
  };
  return { narrator, polish, interviewer };
}

const askCheck = (checks: { rule: string; ok: boolean; detail: string }[]) =>
  checks.find((c) => c.rule === 'ask');

describe('the polish with the Ask phase', () => {
  it('gives the recorded likes to the polish as Joe confirmed them', async () => {
    const { narrator, polish } = await setup({});
    await polish();
    expect(vi.mocked(narrator.polish).mock.calls[0]![0].likes).toEqual([
      like(),
    ]);
  });

  it('marks the line that came from a recorded like, with its photo', async () => {
    const { polish } = await setup({
      edits: [
        {
          kind: 'ask',
          before: '',
          after: 'A chocolatey iced latte.',
          reason: 'From your answer.',
          source: 'ask',
          likeId: 'l1',
        },
        {
          kind: 'speech',
          before: 'Um, a chocolatey',
          after: 'A chocolatey',
          reason: 'filler',
        },
      ],
    });
    const { status, out } = await polish();
    expect(status).toBe(200);
    expect(out.edits[0]).toMatchObject({
      source: 'ask',
      likeId: 'l1',
      photoId: 'p-photo-1',
    });
    expect(out.edits[1]).toMatchObject({ source: 'talk' });
    expect(out.edits[1]).not.toHaveProperty('likeId');
    expect(askCheck(out.checks)?.ok).toBe(true);
  });

  it('fails the checks for a line whose like is not recorded', async () => {
    const { out } = await (
      await setup({
        edits: [
          {
            kind: 'ask',
            before: '',
            after: 'A nutty iced latte.',
            reason: 'From your answer.',
            source: 'ask',
            likeId: 'ghost',
          },
        ],
      })
    ).polish();
    expect(askCheck(out.checks)).toMatchObject({ ok: false });
    expect(out.edits[0]).toMatchObject({ source: 'ask', photoId: null });
  });

  it('refuses a chip word that Joe did not tap or say', async () => {
    const { out } = await (
      await setup(
        { caption: 'A chocolatey and nutty iced latte. #worldcoffeetour' },
        { offered: ['chocolatey', 'nutty', 'bright'] },
      )
    ).polish();
    const check = askCheck(out.checks);
    expect(check?.ok).toBe(false);
    expect(check?.detail).toContain('nutty');
    expect(check?.detail).not.toContain('chocolatey');
  });

  it('passes a copy with only the chips that Joe tapped', async () => {
    const { out } = await (
      await setup({}, { offered: ['chocolatey', 'nutty'] })
    ).polish();
    expect(askCheck(out.checks)?.ok).toBe(true);
  });

  it('lets the body drop a like, but never add one', async () => {
    const { narrator, polish } = await setup(
      {},
      { likes: [like(), like({ id: 'l2', text: 'bright' })] },
    );
    await polish({
      interview: {
        asked: 1,
        likes: [
          like({ id: 'l2', text: 'bright' }),
          like({ id: 'l3', text: 'invented' }),
        ],
      },
    });
    expect(
      vi.mocked(narrator.polish).mock.calls[0]![0].likes?.map((l) => l.text),
    ).toEqual(['bright']);
  });

  it('refuses an interview that is not a list of likes', async () => {
    const { status } = await (
      await setup({})
    ).polish({
      interview: { likes: 'all' },
    });
    expect(status).toBe(400);
  });

  it('counts a like as Joe’s words for the em dash rule', async () => {
    const { out } = await (
      await setup(
        { caption: 'Smooth — chocolatey. #worldcoffeetour' },
        { likes: [like({ text: 'smooth — chocolatey', via: 'said' })] },
      )
    ).polish();
    expect(out.checks.find((c) => c.rule === 'dash')?.ok ?? true).toBe(true);
  });

  it('adds no Ask check to a polish with no Ask phase', async () => {
    const { out } = await (await setup({}, { likes: [] })).polish();
    expect(askCheck(out.checks)).toBeUndefined();
  });
});
