// The place of a new cafe from the phone at the cafe: the position, then Photon (OpenStreetMap,
// no key) finds the cafe by its name near there, or else the address of the position.
import { defineMeridian } from '@meridian-ts/core';
import { photon } from '@meridian-ts/photon';
import { cafeOfPlace } from '../server/cafe-place';
import type { CafeInput } from '../server/posts-store';

const PLACES = defineMeridian({ geocoding: photon() }).geocoding;

/** A name match farther than this from the phone is another cafe of the same name. */
const NEAR_METRES = 1000;

const here = () =>
  new Promise<{ lat: number; lng: number }>((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      reject,
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    ),
  );

const metres = (
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
) => {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * 6371000;
};

/** The fields of a new cafe; only the name when the phone cannot give its position. */
export async function locateCafe(name: string): Promise<CafeInput> {
  let position;
  try {
    position = await here();
  } catch {
    return { name };
  }
  try {
    const [match] = await PLACES.forward(name, {
      proximity: position,
      limit: 1,
    });
    if (match && metres(position, match.location) <= NEAR_METRES)
      return cafeOfPlace(name, match);
    const [address] = await PLACES.reverse(position, { limit: 1 });
    return cafeOfPlace(name, {
      location: position,
      ...(address?.address ? { address: address.address } : {}),
    });
  } catch {
    return cafeOfPlace(name, { location: position });
  }
}
