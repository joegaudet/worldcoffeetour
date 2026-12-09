// A new cafe from the phone at the cafe: a geocoded place (Photon, through Meridian) becomes the
// cafe fields, so a capture has a pinned cafe without the cafe page.
import type { CafeInput } from './posts-store';

/** The ISO 3166-1 alpha-2 codes of each continent (the continents of app/schema/cafe.json). */
const CODES: Record<string, string> = {
  Africa:
    'DZ AO BJ BW BF BI CV CM CF TD KM CD CG CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU YT MA MZ NA NE NG RE RW SH ST SN SC SL SO ZA SS SD TZ TG TN UG EH ZM ZW',
  Antarctica: 'AQ BV GS HM TF',
  Asia: 'AF AM AZ BH BD BT BN KH CN CY GE HK IN ID IR IQ IL JP JO KZ KW KG LA LB MO MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE IO',
  Europe:
    'AX AL AD AT BY BE BA BG HR CZ DK EE FO FI FR DE GI GR GG HU IS IE IM IT JE XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SJ SE CH UA GB VA',
  'North America':
    'AI AG AW BS BB BZ BM BQ CA KY CR CU CW DM DO SV GL GD GP GT HT HN JM MQ MX MS NI PA PR BL KN LC MF PM VC SX TT TC US VG VI UM',
  Oceania:
    'AS AU CK FJ PF GU KI MH FM NR NC NZ NU NF MP PW PG PN WS SB TK TO TV VU WF CX CC',
  'South America': 'AR BO BR CL CO EC FK GF GY PY PE SR UY VE',
};

const CONTINENT = new Map(
  Object.entries(CODES).flatMap(([continent, codes]) =>
    codes.split(' ').map((code) => [code, continent] as const),
  ),
);

export const continentOf = (countryCode: string) =>
  CONTINENT.get(countryCode.toUpperCase());

/** The parts of a Meridian place that a cafe uses. */
export interface PlaceLike {
  location: { lat: number; lng: number };
  address?: {
    houseNumber?: string;
    street?: string;
    district?: string;
    city?: string;
    county?: string;
    country?: string;
    countryCode?: string;
  };
}

export function cafeOfPlace(
  name: string,
  { location, address: a = {} }: PlaceLike,
): CafeInput {
  const street = [a.houseNumber, a.street].filter(Boolean).join(' ');
  const city = a.city ?? a.county;
  const continent = a.countryCode ? continentOf(a.countryCode) : undefined;
  return {
    name,
    lat: location.lat,
    lng: location.lng,
    ...(street ? { address: street } : {}),
    ...(a.district ? { neighbourhood: a.district } : {}),
    ...(city ? { city } : {}),
    ...(a.country ? { country: a.country } : {}),
    ...(continent ? { continent } : {}),
  };
}
