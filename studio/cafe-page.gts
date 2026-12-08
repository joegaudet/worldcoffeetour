import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { on } from '@ember/modifier';
import { LinkTo } from '@ember/routing';
import { service } from '@ember/service';
import type Owner from '@ember/owner';
import { Breadcrumb, Button } from '@ember-joinery/ember';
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

interface Signature {
  Args: {
    cafe: CafeDetail;
    onSave: (input: CafeInput) => Promise<CafeResult>;
    /** MapLibre. The tests give one that never loads. */
    mapLib?: Promise<typeof import('maplibre-gl')>;
  };
}

interface Pin {
  lat: number;
  lng: number;
}

type Model = Record<string, unknown>;

/** The form has the cafe fields of app/schema/cafe.json. The map and the coordinates set the pin. */
const formFields: Record<string, unknown> = { ...cafeSchema.properties };
delete formFields['lat'];
delete formFields['lng'];
const FORM_SCHEMA = { ...cafeSchema, properties: formFields };

/** OpenStreetMap place search through Photon: no key. */
const PLACES = defineMeridian({ geocoding: photon() }).geocoding;

const BAD_COORDS = 'Give the coordinates as: latitude, longitude.';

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
    <article class="studio-post" data-testid="studio-cafe">
      <header class="studio-post-head">
        <Breadcrumb data-testid="studio-crumbs" as |crumbs|>
          <crumbs.List>
            <crumbs.Item>
              <LinkTo @route="studio.cafes" {{crumbs.link}}>Cafes</LinkTo>
            </crumbs.Item>
            <crumbs.Separator />
            <crumbs.Item>
              <crumbs.Page>{{this.cafe.name}}</crumbs.Page>
            </crumbs.Item>
          </crumbs.List>
        </Breadcrumb>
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
            <p class="muted">Search the map, click it, or drag the pin.</p>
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
            >Remove the pin</Button>
          {{/if}}
        </aside>
      </div>
    </article>
  </template>
}
