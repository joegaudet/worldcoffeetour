import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildStops,
  mediaIdOf,
  parseHomeCards,
  parseRating,
  parseSitePost,
  type IgPost,
} from './import-lib';

const site = (name: string) => readFileSync(`data/site/${name}`, 'utf8');
const ig = JSON.parse(
  readFileSync('data/ig-worldcoffeetour.json', 'utf8'),
) as IgPost[];
const paths = readFileSync('data/site/paths.txt', 'utf8').trim().split('\n');
const sitePosts = paths.map((p) =>
  parseSitePost(site(`${p.slice('/coffee/'.length, -1)}.html`), p),
);

describe('parseRating', () => {
  it('counts the cups and keeps the plus', () => {
    expect(parseRating('koffee mameya - ☕☕☕☕☕+')).toBe('5+');
    expect(parseRating('☕ ☕ ☕')).toBe('3');
    expect(parseRating('no cups')).toBeNull();
  });
});

describe('parseSitePost', () => {
  it('reads one post page', () => {
    const post = parseSitePost(
      site('2024-01-16-koffee-mameya.html'),
      '/coffee/2024-01-16-koffee-mameya/',
    );
    expect(post).toMatchObject({
      slug: '2024-01-16-koffee-mameya',
      title: 'koffee mameya',
      rating: '5+',
      city: 'Tokyo',
      country: 'Japan',
      visitedOn: '2024-01-16',
      lat: 35.6684763,
      lng: 139.7108953,
    });
    expect(post.caption).toMatch(/^Possibly the best coffee experience/);
    expect(post.images).toHaveLength(1);
  });
});

describe('parseHomeCards', () => {
  it('gives the continent of each stop', () => {
    const cards = parseHomeCards(site('index.html'));
    expect(cards.get('2024-01-16-koffee-mameya')).toEqual({
      continent: 'Asia',
      country: 'Japan',
      city: 'Tokyo',
    });
    expect(cards.size).toBe(71);
  });
});

describe('mediaIdOf', () => {
  it('reads the media ID at the end of a photo file name', () => {
    expect(
      mediaIdOf(
        '/assets/images/posts/202401/470219713_18483347077001623_1381117889439834312_n_17863362717037374.jpg',
      ),
    ).toBe('17863362717037374');
  });
});

describe('buildStops', () => {
  const stops = buildStops({
    ig,
    sitePosts,
    cards: parseHomeCards(site('index.html')),
  });

  it('makes one stop for each post, with no copies', () => {
    expect(stops).toHaveLength(128);
    expect(new Set(stops.map((s) => s.slug)).size).toBe(128);
  });

  it('publishes the 71 site stops and drafts the 57 Instagram-only stops', () => {
    expect(stops.filter((s) => s.status === 'published')).toHaveLength(71);
    expect(stops.filter((s) => s.status === 'draft')).toHaveLength(57);
  });

  it('joins 70 site posts to their Instagram post', () => {
    expect(
      stops.filter((s) => s.status === 'published' && s.igMediaId),
    ).toHaveLength(70);
  });

  it('keeps the old URL of each site stop', () => {
    const slugs = new Set(stops.map((s) => s.slug));
    for (const p of paths)
      expect(
        slugs.has(decodeURIComponent(p.slice('/coffee/'.length, -1))),
      ).toBe(true);
  });
});
