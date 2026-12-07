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
};

describe('toTourStop', () => {
  it('makes a stop of a row: numbers for the location, only text photos', () => {
    expect(toTourStop(row)).toEqual({
      ...row,
      lng: -71.62,
      photos: ['https://blob/1.jpg'],
    });
  });

  it('keeps a stop with no location off the globe', () => {
    expect(toTourStop({ ...row, lat: null })).toBeNull();
  });

  it('gives empty text for a missing place and caption', () => {
    expect(toTourStop({ ...row, city: null, caption: null })).toMatchObject({
      city: '',
      caption: '',
    });
  });
});
