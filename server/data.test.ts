import { describe, expect, it } from 'vitest';
import { toTourStop } from './data';

const row = {
  slug: 'wip-coffee',
  title: 'WIP Coffee',
  rating: '5',
  visited: '2025-08-29',
  caption: 'Fantastic stop.',
  city: 'Valparaíso',
  country: 'Chile',
  continent: 'South America',
  lat: -33.04,
  lng: '-71.62',
  ig: null,
  photos: ['https://blob/1.jpg', null],
  story: null,
};

describe('toTourStop', () => {
  it('makes a stop of a row: numbers for the location, only text photos', () => {
    expect(toTourStop(row)).toEqual({
      slug: row.slug,
      title: row.title,
      rating: row.rating,
      visited: row.visited,
      caption: row.caption,
      city: row.city,
      country: row.country,
      continent: row.continent,
      lat: row.lat,
      ig: null,
      lng: -71.62,
      photos: ['https://blob/1.jpg'],
      videos: [],
      storyHtml: null,
    });
  });

  it('gives the clips of a capture with their stills, and drops a clip with no file', () => {
    expect(
      toTourStop({
        ...row,
        videos: [
          { src: 'https://blob/c.mp4', poster: 'https://blob/c.jpg' },
          { src: null, poster: null },
        ],
      })?.videos,
    ).toEqual([{ src: 'https://blob/c.mp4', poster: 'https://blob/c.jpg' }]);
  });

  it('keeps a stop with no location off the globe', () => {
    expect(toTourStop({ ...row, lat: null })).toBeNull();
  });

  it('keeps a stop with no city, country or continent off the globe (the links need them)', () => {
    expect(toTourStop({ ...row, continent: null })).toBeNull();
    expect(toTourStop({ ...row, city: '' })).toBeNull();
    expect(toTourStop({ ...row, country: null })).toBeNull();
  });

  it('gives empty text for a missing caption', () => {
    expect(toTourStop({ ...row, caption: null })).toMatchObject({
      caption: '',
    });
  });

  it('makes HTML of the Markdown story', () => {
    const stop = toTourStop({
      ...row,
      story: '## The cup\n\nA **bright** cortado.',
    });
    expect(stop?.storyHtml).toBe(
      '<h2>The cup</h2>\n<p>A <strong>bright</strong> cortado.</p>',
    );
  });

  it('escapes raw HTML in a story, and drops a javascript: link', () => {
    const html = toTourStop({
      ...row,
      story:
        'Hi <script>alert(1)</script> <img src=x onerror=alert(1)> [x](javascript:alert(1))',
    })?.storyHtml;
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('&lt;script&gt;');
  });
});
