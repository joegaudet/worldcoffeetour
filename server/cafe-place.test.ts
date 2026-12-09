import { describe, expect, it } from 'vitest';
import { cafeOfPlace, continentOf } from './cafe-place';

describe('continentOf', () => {
  it('gives the continent of a country code, in any case', () => {
    expect(continentOf('CA')).toBe('North America');
    expect(continentOf('cl')).toBe('South America');
    expect(continentOf('IE')).toBe('Europe');
    expect(continentOf('MX')).toBe('North America');
    expect(continentOf('JP')).toBe('Asia');
    expect(continentOf('AU')).toBe('Oceania');
    expect(continentOf('KE')).toBe('Africa');
    expect(continentOf('XX')).toBeUndefined();
  });
});

describe('cafeOfPlace', () => {
  it('makes a pinned cafe of a place: the pin, the address, the city, the country and its continent', () => {
    expect(
      cafeOfPlace('Pace Coffee', {
        location: { lat: -33.4372, lng: -70.6506 },
        address: {
          houseNumber: '12',
          street: 'Merced',
          district: 'Lastarria',
          city: 'Santiago',
          country: 'Chile',
          countryCode: 'CL',
        },
      }),
    ).toEqual({
      name: 'Pace Coffee',
      lat: -33.4372,
      lng: -70.6506,
      address: '12 Merced',
      neighbourhood: 'Lastarria',
      city: 'Santiago',
      country: 'Chile',
      continent: 'South America',
    });
  });

  it('keeps only the parts that the place has', () => {
    expect(
      cafeOfPlace('Kiosk', {
        location: { lat: 1, lng: 2 },
        address: { county: 'Somewhere', countryCode: 'ZZ' },
      }),
    ).toEqual({ name: 'Kiosk', lat: 1, lng: 2, city: 'Somewhere' });
  });
});
