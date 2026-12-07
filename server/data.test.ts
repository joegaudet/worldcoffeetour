import { describe, expect, it } from 'vitest';
import { groupByCity, toPins, type StopCard } from './data';

const card = (over: Partial<StopCard>): StopCard => ({
  slug: 's',
  title: 'T',
  rating: '4',
  visitedOn: '2024-01-01',
  city: 'Tokyo',
  country: 'Japan',
  continent: 'Asia',
  photo: null,
  lat: 35.67,
  lng: 139.7,
  ...over,
});

describe('groupByCity', () => {
  it('puts the city with the latest stop first, and the stops of a city newest first', () => {
    const groups = groupByCity([
      card({ slug: 'a', city: 'Tokyo', visitedOn: '2024-01-16' }),
      card({
        slug: 'b',
        city: 'Santiago',
        country: 'Chile',
        continent: 'South America',
        visitedOn: '2025-08-22',
      }),
      card({ slug: 'c', city: 'Tokyo', visitedOn: '2024-01-20' }),
    ]);
    expect(groups.map((g) => g.city)).toEqual(['Santiago', 'Tokyo']);
    expect(groups[1]!.stops.map((s) => s.slug)).toEqual(['c', 'a']);
    expect(groups[1]).toMatchObject({
      country: 'Japan',
      continent: 'Asia',
      count: 2,
    });
  });

  it('puts the stops with no city in "Somewhere"', () => {
    const groups = groupByCity([
      card({ city: null, country: null, continent: null }),
    ]);
    expect(groups[0]).toMatchObject({ city: 'Somewhere', country: null });
  });
});

describe('toPins', () => {
  it('gives one pin for each stop with a location, with the fields of the popup', () => {
    const pins = toPins([
      card({ slug: 'a', title: 'Koffee Mameya', rating: '5+' }),
      card({ slug: 'b', lat: null, lng: null }),
    ]);
    expect(pins).toEqual([
      {
        slug: 'a',
        title: 'Koffee Mameya',
        place: 'Tokyo, Japan',
        rating: '5+',
        lat: 35.67,
        lng: 139.7,
      },
    ]);
  });
});
