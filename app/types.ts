// The shapes that the server gives the pages (server/data.ts has the same shapes).
export type Rating = '1' | '2' | '3' | '4' | '5' | '5+';

export interface StopCard {
  slug: string;
  title: string;
  rating: Rating | null;
  visitedOn: string;
  city: string | null;
  country: string | null;
  continent: string | null;
  photo: string | null;
  lat: number | null;
  lng: number | null;
}

/** One pin of the map, with the fields of its popup. */
export interface Pin {
  slug: string;
  title: string;
  place: string;
  rating: Rating | null;
  lat: number;
  lng: number;
}

export interface StopPage extends StopCard {
  caption: string;
  photos: string[];
  neighbourhood: string | null;
  instagram: string | null;
  website: string | null;
  igPermalink: string | null;
  story: string[];
}

export interface CityGroup {
  city: string;
  country: string | null;
  continent: string | null;
  count: number;
  stops: StopCard[];
}
