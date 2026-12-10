// The interview of a draft in the posts store (posts.interview, db/migrations/007_interview.sql).
import { describe, expect, it } from 'vitest';
import { memoryPosts, type PostRow } from './posts-store';
import type { Like } from '../studio/interview-types';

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

const like = (over: Partial<Like> = {}): Like => ({
  id: 'l1',
  kind: 'like',
  text: 'chocolatey',
  photoId: 'p-photo-1',
  via: 'tap',
  ...over,
});

describe('the interview of a draft', () => {
  it('has no interview before the Ask phase', async () => {
    const posts = memoryPosts([row]);
    expect((await posts.get('p'))?.interview).toBeUndefined();
  });

  it('stores the likes and reads them back', async () => {
    const posts = memoryPosts([row]);
    await posts.addLike('p', like());
    await posts.addLike(
      'p',
      like({ id: 'l2', kind: 'dislike', text: 'too sweet', via: 'said' }),
    );
    expect((await posts.get('p'))?.interview).toEqual({
      likes: [
        like(),
        like({ id: 'l2', kind: 'dislike', text: 'too sweet', via: 'said' }),
      ],
      asked: 0,
    });
  });

  it('keeps two likes that come at the same time', async () => {
    const posts = memoryPosts([row]);
    await Promise.all([
      posts.addLike('p', like()),
      posts.addLike('p', like({ id: 'l2', text: 'bright' })),
    ]);
    expect((await posts.get('p'))?.interview?.likes.map((l) => l.id)).toEqual([
      'l1',
      'l2',
    ]);
  });

  it('counts the questions up to the limit, and no further', async () => {
    const posts = memoryPosts([row]);
    expect((await posts.addQuestion('p', 2))?.asked).toBe(1);
    expect((await posts.addQuestion('p', 2))?.asked).toBe(2);
    expect(await posts.addQuestion('p', 2)).toBeNull();
    expect((await posts.get('p'))?.interview?.asked).toBe(2);
  });

  it('gives null for a post that does not exist', async () => {
    const posts = memoryPosts([row]);
    expect(await posts.addLike('nope', like())).toBeNull();
    expect(await posts.addQuestion('nope', 3)).toBeNull();
  });
});
