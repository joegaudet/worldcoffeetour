import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { on } from '@ember/modifier';
import { service } from '@ember/service';
import type Owner from '@ember/owner';
import { isDestroying } from '@ember/destroyable';
import type RouterService from '@ember/routing/router-service';
import { modifier } from 'ember-modifier';
import type StudioCrumbsService from '../app/services/studio-crumbs';
import { Button, Icon } from '@ember-joinery/ember';
import StudioCrumbs from './studio-crumbs';
import { SchemaForm } from '@ember-formwright/json-schema';
import { MeridianMap } from '@meridian-ts/ember';
import { defineMeridian } from '@meridian-ts/core';
import { photon } from '@meridian-ts/photon';
import type { Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl';
import cafeSchema from '../app/schema/cafe.json';
import type ThemeService from '../app/services/theme';
import { loadMapLib } from '../app/utils/map-lib';
import type { CafeDetail, CafeInput } from '../server/posts-store';
import type { CafeResult } from './types';
import { X } from './icons';

interface Signature {
  Args: {
    cafe: CafeDetail;
    onSave: (input: CafeInput) => Promise<CafeResult>;
    /** MapLibre. The tests give one that never loads. */
    mapLib?: Promise<typeof import('maplibre-gl')>;
    /** The cafe is beside the cafes list (the open iPhone Duo): the rail has no Back. */
    pane?: boolean;
  };
}

interface Pin {
  lat: number;
  lng: number;
}

type Model = Record<string, unknown>;

const CAFES = [{ label: 'Cafes', route: 'studio.cafes' }];

/** The form has the cafe fields of app/schema/cafe.json. The map and the coordinates set the pin. */
const formFields: Record<string, unknown> = { ...cafeSchema.properties };
delete formFields['lat'];
delete formFields['lng'];
const FORM_SCHEMA = { ...cafeSchema, properties: formFields };

/** OpenStreetMap place search through Photon: no key. */
const PLACES = defineMeridian({ geocoding: photon() }).geocoding;

const BAD_COORDS = 'Write the coordinates like 43.6532, -79.3832.';

/** "43.65, -79.4" (as Google Maps copies it) as a pin, or null. */
export function readCoords(text: string): Pin | null {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(text);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;

const modelOf = (cafe: CafeDetail): Model =>
  Object.fromEntries(
    Object.entries(cafe).filter(
      ([k, v]) => k in formFields && v !== undefined && v !== null,
    ),
  );

/** The cafe to save: each field with a value, and the pin. */
const inputOf = (model: Model, pin: Pin | null): CafeInput => ({
  ...(Object.fromEntries(
    Object.entries(model).filter(
      ([k, v]) => k in formFields && typeof v === 'string' && v.trim() !== '',
    ),
  ) as unknown as CafeInput),
  ...(pin ? { lat: pin.lat, lng: pin.lng } : {}),
});

/** One cafe in the studio: its fields, and its pin on a Meridian map. */
export default class CafePage extends Component<Signature> {
  @service declare theme: ThemeService;
  @service declare router: RouterService;
  @service('studio-crumbs') declare crumbs: StudioCrumbsService;

  /** The way back to the cafes, for the Back button of the rail (a phone, the iPhone Duo). */
  way = modifier((element: Element) => {
    const box = element.closest('main') ?? document.scrollingElement;
    if (box) box.scrollTop = 0;
    const back = {
      label: 'Back to Cafes',
      go: () => void this.router.transitionTo('studio.cafes'),
    };
    // After the render: the shell read the way back in this render.
    const later = (change: () => void) =>
      void Promise.resolve().then(() => {
        if (!isDestroying(this.crumbs)) change();
      });
    later(() => (this.crumbs.back = back));
    return () =>
      later(() => {
        if (this.crumbs.back === back) this.crumbs.back = null;
      });
  });
  @tracked cafe: CafeDetail;
  @tracked model: Model;
  @tracked pin: Pin | null;
  @tracked message = '';
  @tracked busy = false;
  map: MapLibreMap | undefined;
  readonly schema = FORM_SCHEMA;
  readonly places = PLACES;

  constructor(owner: Owner, args: Signature['Args']) {
    super(owner, args);
    this.cafe = args.cafe;
    this.model = modelOf(args.cafe);
    this.pin =
      args.cafe.lat != null && args.cafe.lng != null
        ? { lat: args.cafe.lat, lng: args.cafe.lng }
        : null;
  }

  // A getter: the map loads MapLibre only when it renders.
  get mapLib() {
    return this.args.mapLib ?? loadMapLib();
  }

  get pinText(): string {
    return this.pin ? `${this.pin.lat}, ${this.pin.lng}` : '';
  }

  get lngLat(): [number, number] | null {
    return this.pin ? [this.pin.lng, this.pin.lat] : null;
  }

  get view() {
    return this.pin
      ? { longitude: this.pin.lng, latitude: this.pin.lat, zoom: 15 }
      : { longitude: -40, latitude: 25, zoom: 1.2 };
  }

  #setPin(lat: number, lng: number, move = false) {
    this.pin = { lat: round(lat), lng: round(lng) };
    if (move) this.map?.flyTo({ center: [lng, lat], zoom: 16 });
  }

  loaded = (map: MapLibreMap) => {
    this.map = map;
  };

  clicked = (event: MapMouseEvent) => {
    this.#setPin(event.lngLat.lat, event.lngLat.lng);
  };

  dragged = ({ lngLat }: { lngLat: Pin }) => {
    this.#setPin(lngLat.lat, lngLat.lng);
  };

  /** A place from the map search: the pin goes there. */
  chosen = (place: { location: Pin }) => {
    this.#setPin(place.location.lat, place.location.lng);
  };

  typed = (event: Event) => {
    const pin = readCoords((event.target as HTMLInputElement).value);
    if (!pin) {
      this.message = BAD_COORDS;
      return;
    }
    this.message = '';
    this.#setPin(pin.lat, pin.lng, true);
  };

  removePin = () => {
    this.pin = null;
  };

  submit = async (model: object) => {
    this.busy = true;
    try {
      const result = await this.args.onSave(inputOf(model as Model, this.pin));
      if (result.ok) {
        this.cafe = result.cafe;
        this.model = modelOf(result.cafe);
        this.message = 'Saved.';
      } else {
        this.message = result.message;
      }
    } finally {
      this.busy = false;
    }
  };

  <template>
    {{#unless @pane}}
      <span hidden {{this.way}}></span>
    {{/unless}}
    <article class="studio-post" data-testid="studio-cafe">
      <header class="studio-post-head">
        <StudioCrumbs @trail={{CAFES}} @page={{this.cafe.name}} />
        <h1 class="display">{{this.cafe.name}}</h1>
        <p class="muted studio-hint">
          {{#if this.cafe.pinned}}On the globe.{{else}}To be on the globe, the
            cafe needs a pin, a city, a country and a continent.{{/if}}
        </p>
        <p role="status" class="studio-message">{{this.message}}</p>
      </header>

      <div class="studio-post-body">
        <SchemaForm
          @schema={{this.schema}}
          @model={{this.model}}
          @submitText="Save"
          @onSubmit={{this.submit}}
          @disabled={{this.busy}}
          class="studio-form"
        />

        <aside class="studio-post-side cafe-pin">
          <section>
            <h2>Pin</h2>
            <p data-testid="cafe-pin">{{if this.pin this.pinText "No pin"}}</p>
            <p class="muted">Search, tap the map, or drag the pin.</p>
          </section>
          <MeridianMap
            @mapStyle={{this.theme.mapStyle}}
            @mapLib={{this.mapLib}}
            @initialViewState={{this.view}}
            @onLoad={{this.loaded}}
            @onClick={{this.clicked}}
            class="cafe-map"
            as |map|
          >
            <map.GeocoderControl
              @provider={{this.places}}
              @marker={{false}}
              @zoom={{16}}
              @onSelect={{this.chosen}}
              @position="top-left"
              placeholder="Search places"
            />
            <map.NavigationControl @position="bottom-right" />
            {{#if this.lngLat}}
              <map.Marker
                @lngLat={{this.lngLat}}
                @draggable={{true}}
                @onDragEnd={{this.dragged}}
              />
            {{/if}}
          </MeridianMap>
          <label class="cafe-coords">
            <span>Coordinates</span>
            <input
              type="text"
              placeholder="43.6532, -79.3832"
              value={{this.pinText}}
              {{on "change" this.typed}}
            />
          </label>
          {{#if this.pin}}
            <Button
              @variant="ghost"
              type="button"
              class="cafe-pin-remove"
              {{on "click" this.removePin}}
            ><Icon @icon={{X}} />Remove the pin</Button>
          {{/if}}
        </aside>
      </div>
    </article>
  </template>
}
