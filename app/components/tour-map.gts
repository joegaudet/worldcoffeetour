import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { fn, hash } from '@ember/helper';
import { MeridianMap } from '@meridian-ts/ember';
import type { Pin } from 'worldcoffeetour/types';
import { boundsOf, MAP_STYLE } from 'worldcoffeetour/utils/map';
// MapLibre 6 runs its tiles in a module worker. Vite copies the worker file and gives its URL.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

/**
 * MapLibre and its stylesheet, with the URL of its worker in the build. Meridian loads the
 * stylesheet only with its own loader, so this loader loads it too.
 */
const loadMapLib = async () => {
  const [maplibre] = await Promise.all([
    import('maplibre-gl'),
    import('maplibre-gl/dist/maplibre-gl.css'),
  ]);
  maplibre.setWorkerUrl(workerUrl);
  return maplibre;
};

interface Signature {
  Args: {
    pins: Pin[];
    label: string;
    /** The zoom for one pin (the stop page). Many pins fit the map to all of them. */
    zoom?: number;
  };
}

const lngLat = (pin: Pin): [number, number] => [pin.lng, pin.lat];

/**
 * The tour map (Meridian on MapLibre, on the dark CARTO basemap of the old site). A cup pin for
 * each stop; a click opens a popup with the name, the place and a link to the stop.
 */
export default class TourMap extends Component<Signature> {
  @tracked selected: Pin | null = null;

  get initialViewState() {
    const { pins, zoom } = this.args;
    if (pins.length === 1 || zoom) {
      const [first] = pins;
      return first ? { center: lngLat(first), zoom: zoom ?? 13 } : { zoom: 1 };
    }
    return {
      bounds: boundsOf(pins),
      fitBoundsOptions: { padding: 48, maxZoom: 12 },
    };
  }

  mapLib = loadMapLib();

  @action select(pin: Pin) {
    this.selected = pin;
  }

  @action close() {
    this.selected = null;
  }

  <template>
    <MeridianMap
      @mapStyle={{MAP_STYLE}}
      @mapLib={{this.mapLib}}
      @initialViewState={{this.initialViewState}}
      @options={{hash cooperativeGestures=true}}
      class="tour-map-canvas"
      aria-label={{@label}}
      as |map|
    >
      {{#each @pins as |pin|}}
        <map.Marker @lngLat={{lngLat pin}} @onClick={{fn this.select pin}}>
          <button
            type="button"
            class="cup-pin"
            aria-label={{pin.title}}
          >☕</button>
        </map.Marker>
      {{/each}}
      {{#if this.selected}}
        <map.Popup
          @lngLat={{lngLat this.selected}}
          @offset={{18}}
          @label={{this.selected.title}}
          @className="cup-popup"
          @maxWidth="16rem"
          @onClose={{this.close}}
        >
          <div class="cup-popup-body">
            <strong>{{this.selected.title}}</strong>
            <span class="mono">{{this.selected.place}}</span>
            <a href="/coffee/{{this.selected.slug}}/">Read the stop →</a>
          </div>
        </map.Popup>
      {{/if}}
      <map.NavigationControl @position="top-right" @showCompass={{false}} />
    </MeridianMap>
  </template>
}
