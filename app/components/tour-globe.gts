import Component from '@glimmer/component';
import { action } from '@ember/object';
import { service } from '@ember/service';
import { hash } from '@ember/helper';
import { LinkTo } from '@ember/routing';
import { MeridianMap } from '@meridian-ts/ember';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type TourService from 'worldcoffeetour/services/tour';
import type StageService from 'worldcoffeetour/services/stage';
import type ThemeService from 'worldcoffeetour/services/theme';
import type { Stop } from 'worldcoffeetour/utils/tour';
// MapLibre 6 runs its tiles in a module worker. Vite copies the worker file and gives its URL.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

/** MapLibre, its stylesheet and its worker. Meridian calls it in the browser only. */
async function loadMapLib() {
  const [maplibre] = await Promise.all([
    import('maplibre-gl'),
    import('maplibre-gl/dist/maplibre-gl.css'),
  ]);
  maplibre.setWorkerUrl(workerUrl);
  return maplibre;
}

const lngLat = (s: Stop): [number, number] => [s.lng, s.lat];

/**
 * The globe of the site, in the application template, so it stays when the route changes. The
 * pages move it through the stage service. On the server it is an empty frame (Meridian makes
 * the map in a modifier). It is a picture for screen readers: the steps, the now card and the
 * palette give the same stops as text, so the pins are out of the tab order.
 */
export default class TourGlobe extends Component {
  @service declare tour: TourService;
  @service declare stage: StageService;
  @service declare theme: ThemeService;

  // A getter: Meridian reads it only in the browser, so the server never loads MapLibre.
  get mapLib() {
    return loadMapLib();
  }

  pinClass = (slug: string) => {
    const { current, focus } = this.stage;
    return [
      'cup-pin',
      current === slug ? 'is-active' : '',
      focus && !focus.has(slug) ? 'is-dim' : '',
    ].join(' ');
  };

  @action loaded(map: MapLibreMap) {
    // Each new style (the first one, or a theme swap) needs the globe and the atmosphere again.
    const dress = () => {
      map.setProjection({ type: 'globe' });
      const light = this.theme.current === 'light';
      map.setSky({
        'sky-color': light ? '#cfe3f2' : '#1b2430',
        'horizon-color': light ? '#f3e6d4' : '#3a2c1f',
        'fog-color': light ? '#f5efe6' : '#0a0a0a',
        'atmosphere-blend': [
          'interpolate',
          ['linear'],
          ['zoom'],
          0,
          1,
          5,
          1,
          7,
          0,
        ],
      });
    };
    dress();
    map.on('style.load', dress);
    map
      .getContainer()
      .querySelector('.maplibregl-ctrl-attrib')
      ?.classList.remove('maplibregl-compact-show');
    this.stage.attach(map);
  }

  <template>
    <div class="tour-globe globe-space" aria-hidden="true">
      <MeridianMap
        @mapStyle={{this.theme.mapStyle}}
        @mapLib={{this.mapLib}}
        @initialViewState={{hash longitude=-60 latitude=25 zoom=1.4}}
        @options={{hash
          keyboard=false
          minZoom=0.4
          attributionControl=(hash compact=true)
        }}
        @onLoad={{this.loaded}}
        class="tour-globe-canvas"
        as |map|
      >
        {{#each this.tour.tour.stops as |stop|}}
          <map.Marker @lngLat={{lngLat stop}}>
            <LinkTo
              @route="coffee"
              @model={{stop.slug}}
              class={{this.pinClass stop.slug}}
              tabindex="-1"
            ><span aria-hidden="true">☕</span></LinkTo>
          </map.Marker>
        {{/each}}
      </MeridianMap>
    </div>
  </template>
}
