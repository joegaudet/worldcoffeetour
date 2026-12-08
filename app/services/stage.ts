import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';
import type { Map as MapLibreMap, PaddingOptions } from 'maplibre-gl';
import type { Stop } from 'worldcoffeetour/utils/tour';
import { STACKED } from 'worldcoffeetour/utils/format';

export interface Camera {
  center: [number, number];
  zoom: number;
  pitch?: number;
  bearing?: number;
  padding?: PaddingOptions;
  duration?: number;
}

const reducedMotion = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches;

const NO_PADDING: PaddingOptions = { top: 0, bottom: 0, left: 0, right: 0 };

/**
 * The stage: the globe camera, the stop in view and the place in view. The pages and the bottom
 * bar talk to the globe through it. Before the map loads (and on the server) a move waits.
 */
export default class StageService extends Service {
  /** The slug of the stop in view (the now card, the timeline mark, the lit pin). */
  @tracked current: string | null = null;
  /** The stops in the set in view (a trip, a region); the other pins dim. Null: all. */
  @tracked focus: Set<string> | null = null;
  /** The region and the city in view, for the Regions strip. */
  @tracked place: { regionId: string | null; cityId: string | null } = {
    regionId: null,
    cityId: null,
  };

  map: MapLibreMap | null = null;
  /**
   * What a timeline mark does. The page in view sets it (the globe steps scroll to the stop);
   * the default opens the stop.
   */
  onPick: ((stop: Stop) => void) | null = null;
  openStop: ((stop: Stop) => void) | null = null;

  /** After a drag or a zoom by the user (not a flight): the page in view follows the globe. */
  onSettle: ((map: MapLibreMap) => void) | null = null;
  /** True when a card opens the stop with the page turn (components/globe-steps.gts). */
  turn = false;

  pick(stop: Stop) {
    (this.onPick ?? this.openStop)?.(stop);
  }
  /** A move that waits for the map. */
  private pending: ((map: MapLibreMap) => void) | null = null;

  attach(map: MapLibreMap) {
    this.map = map;
    let byUser = false;
    map.on('movestart', (event: { originalEvent?: Event }) => {
      byUser = Boolean(event.originalEvent);
    });
    map.on('moveend', () => {
      if (!byUser) return;
      byUser = false;
      // After this event: a new flight inside the map's own frame fails ("already running").
      setTimeout(() => this.onSettle?.(map));
    });
    this.pending?.(map);
    this.pending = null;
  }

  /** Flies the camera; with reduced motion it jumps. */
  go(camera: Camera) {
    if (!this.map) {
      this.pending = () => this.go(camera);
      return;
    }
    const to = {
      center: camera.center,
      zoom: camera.zoom,
      pitch: camera.pitch ?? 0,
      bearing: camera.bearing ?? 0,
      padding: camera.padding ?? NO_PADDING,
    };
    if (reducedMotion()) this.map.jumpTo(to);
    else
      this.map.flyTo({
        ...to,
        duration: camera.duration ?? 1600,
        essential: false,
      });
  }

  /** Shows a stop: far jumps go out to the globe first, near ones stay close. */
  showStop(stop: Stop, previous: Stop | null, padding?: PaddingOptions) {
    this.current = stop.slug;
    this.place = { regionId: stop.regionId, cityId: stop.cityId };
    const far =
      !previous ||
      Math.hypot(previous.lng - stop.lng, previous.lat - stop.lat) > 8;
    this.go({
      center: [stop.lng, stop.lat],
      zoom: far ? 4.5 : 11,
      pitch: far ? 0 : 35,
      padding,
      duration: far ? 2600 : 1400,
    });
  }

  /**
   * A set (a region, a city, a trip) before its first stop: the camera fits all its stops, and
   * the strip keeps the region (and the city) that they share.
   */
  showSet(stops: Stop[], padding?: PaddingOptions) {
    const shared = (key: 'regionId' | 'cityId') =>
      stops.every((s) => s[key] === stops[0]?.[key])
        ? (stops[0]?.[key] ?? null)
        : null;
    this.current = null;
    this.place = { regionId: shared('regionId'), cityId: shared('cityId') };
    if (!stops.length) return;
    const lngs = stops.map((s) => s.lng);
    const lats = stops.map((s) => s.lat);
    const bounds: [[number, number], [number, number]] = [
      [Math.min(...lngs), Math.min(...lats)],
      [Math.max(...lngs), Math.max(...lats)],
    ];
    // Room around the outer pins, and for the header and the dock on a wide screen.
    const edge = matchMedia(STACKED).matches ? 24 : 64;
    const room = {
      top: (padding?.top ?? 0) + edge + (edge > 24 ? 40 : 0),
      bottom: (padding?.bottom ?? 0) + edge + (edge > 24 ? 80 : 0),
      left: (padding?.left ?? 0) + edge,
      right: (padding?.right ?? 0) + edge,
    };
    const fit = (map: MapLibreMap) =>
      map.fitBounds(bounds, {
        padding: room,
        maxZoom: 11,
        duration: reducedMotion() ? 0 : 2000,
        essential: false,
      });
    if (this.map) fit(this.map);
    else this.pending = fit;
  }

  /** The whole globe, turned to the Americas and Europe. */
  showWorld(padding?: PaddingOptions) {
    this.current = null;
    this.place = { regionId: null, cityId: null };
    this.go({
      center: [-60, 25],
      // Stacked: a phone shows the whole globe small; an upright tablet has room for more.
      zoom: matchMedia(STACKED).matches ? (innerWidth >= 600 ? 1 : 0.6) : 1.4,
      padding,
      duration: 2000,
    });
  }
}

declare module '@ember/service' {
  interface Registry {
    stage: StageService;
  }
}
