// Places on the globe, for the deck that follows the map (components/globe-steps.gts).

type LngLat = [number, number];
interface ScreenPoint {
  x: number;
  y: number;
}

const rad = (deg: number) => (deg * Math.PI) / 180;

/** The angle between two places, measured at the centre of the earth, in degrees. */
export function arc([lng1, lat1]: LngLat, [lng2, lat2]: LngLat): number {
  const cos =
    Math.sin(rad(lat1)) * Math.sin(rad(lat2)) +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(rad(lng2 - lng1));
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
}

/** Points more than this arc from the centre of the view are on the far side of the globe. */
const NEAR_SIDE = 80;

/**
 * The point nearest the middle of the screen. `project` turns a place into a screen point (the
 * map's own projection). It skips the far side of the globe, which projects onto the screen
 * too. Null when no point is on the near side.
 */
export function nearest<T extends { lng: number; lat: number }>(
  points: T[],
  center: LngLat,
  project: (lngLat: LngLat) => ScreenPoint,
  middle: ScreenPoint,
): T | null {
  let best: T | null = null;
  let distance = Infinity;
  for (const point of points) {
    if (arc(center, [point.lng, point.lat]) > NEAR_SIDE) continue;
    const p = project([point.lng, point.lat]);
    const d = Math.hypot(p.x - middle.x, p.y - middle.y);
    if (d < distance) {
      distance = d;
      best = point;
    }
  }
  return best;
}
