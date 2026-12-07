import type { TOC } from '@ember/component/template-only';
import type { Pin } from 'worldcoffeetour/types';
import { hash } from '@ember/helper';

const count = (pins: Pin[]) =>
  pins.length === 1 ? '1 stop' : `${pins.length} stops`;
const json = (value: unknown) => JSON.stringify(value);

/**
 * The server markup of a map: the props in `data-map-props`, and a root with a short text. In
 * the browser, `client/main.ts` renders `TourMap` into the root, with the props as args.
 */
const MapIsland: TOC<{
  Element: HTMLDivElement;
  Args: { pins: Pin[]; label: string; zoom?: number };
}> = <template>
  <div
    class="tour-map"
    data-map-props={{json (hash pins=@pins label=@label zoom=@zoom)}}
    ...attributes
  >
    <div class="tour-map-root">
      <p class="tour-map-wait mono muted">{{count @pins}} on the map</p>
    </div>
  </div>
</template>;

export default MapIsland;
