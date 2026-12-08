import Service, { service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import type RouterService from '@ember/routing/router-service';
import {
  defineCommand,
  PaletteMachine,
  Recents,
  type Command,
  type Option,
  type OptionPage,
} from '@scribe-ts/palette';
import type TourService from 'worldcoffeetour/services/tour';
import type SearchService from 'worldcoffeetour/services/search';
import type ThemeService from 'worldcoffeetour/services/theme';
import type NoticeService from 'worldcoffeetour/services/notice';
import type Store from 'worldcoffeetour/services/store';
import { api } from 'worldcoffeetour/utils/api';

const page = (options: Option[]): Promise<OptionPage> =>
  Promise.resolve({ options, next: null });
const matches = (q: string, ...words: string[]) =>
  words.some((w) => w.toLowerCase().includes(q.toLowerCase()));

/** A step that takes typed text: "Use …" (or "Skip" for an optional step). */
const typed =
  (optional = false, more: (q: string) => Option[] = () => []) =>
  (q: string) =>
    page([
      ...(q || optional
        ? [{ label: q ? `Use “${q}”` : 'Skip', value: q }]
        : []),
      ...more(q),
    ]);

/**
 * The Scribe command palette of the site (⌘K, or / outside a text field). The machine lives in
 * the browser only: SitePalette renders it after the app takes over the page.
 */
export default class PaletteService extends Service {
  @service declare router: RouterService;
  @service declare tour: TourService;
  @service declare search: SearchService;
  @service declare theme: ThemeService;
  @service declare notice: NoticeService;
  @service declare store: Store;
  @tracked machine: PaletteMachine | null = null;

  /** Makes the machine (browser only). */
  install(): PaletteMachine {
    this.machine ??= new PaletteMachine({
      commands: this.commands(),
      recents: new Recents({ storageKey: 'wct-palette-recents' }),
      search: {
        provider: this.search.provider(),
        index: 'stops',
        label: (hit) => {
          const doc = hit.document as unknown as Record<string, unknown>;
          return `${String(doc['title'])} · ${String(doc['city'])}`;
        },
        onSelect: (hit) => void this.router.transitionTo('coffee', hit.id),
        perPage: 8,
      },
    });
    return this.machine;
  }

  open() {
    this.install().open();
  }

  /** Opens the palette at the first step of one command (the header menu uses it). */
  openCommand(id: string) {
    const machine = this.install();
    machine.open();
    const command = this.commands().find((c) => c.id === id);
    if (command) machine.pick(command);
  }

  private go = (route: string, ...models: string[]) =>
    void this.router.transitionTo(route, ...models);

  private commands(): Command[] {
    const { tour } = this;
    return [
      defineCommand({
        id: 'go.home',
        title: 'Go to the start of the tour',
        section: 'go-to',
        aliases: ['home', 'globe'],
        run: () => this.go('index'),
      }),
      defineCommand({
        id: 'go.about',
        title: 'About the tour',
        section: 'go-to',
        run: () => this.go('about'),
      }),
      defineCommand({
        id: 'go.region',
        title: 'Go to a region…',
        section: 'go-to',
        aliases: ['continent'],
        steps: [
          {
            name: 'region',
            title: 'Choose a region',
            options: (q) =>
              page(
                tour.tour.regions
                  .filter((r) => matches(q, r.name))
                  .map((r) => ({
                    label: r.name,
                    value: r.id,
                    description: `${r.stops.length} stops`,
                  })),
              ),
          },
        ],
        run: ({ args }) => this.go('region', args['region']!),
      }),
      defineCommand({
        id: 'go.city',
        title: 'Go to a city…',
        section: 'go-to',
        steps: [
          {
            name: 'city',
            title: 'Choose a city',
            options: (q) =>
              page(
                tour.tour.cities
                  .filter((c) => matches(q, c.city, c.country))
                  .map((c) => ({
                    label: c.city,
                    value: c.id,
                    description: `${c.country} · ${c.stops.length} stops`,
                  })),
              ),
          },
        ],
        run: ({ args }) => this.go('city', args['city']!),
      }),
      defineCommand({
        id: 'go.trip',
        title: 'Go to a trip…',
        section: 'go-to',
        steps: [
          {
            name: 'trip',
            title: 'Choose a trip',
            options: (q) =>
              page(
                tour.tour.trips
                  .filter((t) => matches(q, t.name, t.when, ...t.places))
                  .map((t) => ({
                    label: `${t.name} · ${t.when}`,
                    value: t.id,
                    description: `${t.stops.length} stops`,
                  })),
              ),
          },
        ],
        run: ({ args }) => this.go('trip', args['trip']!),
      }),
      defineCommand({
        id: 'stop.comment',
        title: 'Comment on this stop',
        section: 'page',
        needs: ['stop'],
        run: () =>
          document
            .querySelector<HTMLInputElement>('#comments input[name="name"]')
            ?.focus(),
      }),
      defineCommand({
        id: 'app.random',
        title: 'Take me to a random stop',
        aliases: ['surprise', 'shuffle'],
        run: () =>
          this.go(
            'coffee',
            tour.tour.stops[Math.floor(Math.random() * tour.tour.stops.length)]!
              .slug,
          ),
      }),
      defineCommand({
        id: 'app.theme',
        title: 'Switch light and dark mode',
        keys: ['Mod+Shift+L'],
        aliases: ['theme', 'dark', 'light'],
        run: () => this.theme.toggle(),
      }),
      defineCommand({
        id: 'app.link',
        title: 'Copy the link to this page',
        aliases: ['share', 'url'],
        run: async () => {
          await navigator.clipboard.writeText(location.href);
          this.notice.show('Link copied.');
        },
      }),
      defineCommand({
        id: 'app.suggest',
        title: 'Suggest a cafe to Joe',
        aliases: ['recommend', 'tip'],
        steps: [
          { name: 'name', title: 'The name of the cafe', options: typed() },
          {
            name: 'city',
            title: 'The city',
            options: typed(false, (q) =>
              tour.tour.cities
                .filter(
                  (c) => q && c.city.toLowerCase().startsWith(q.toLowerCase()),
                )
                .slice(0, 5)
                .map((c) => ({ label: c.city, value: c.city })),
            ),
          },
          {
            name: 'order',
            title: 'What should Joe order? (optional)',
            options: typed(true),
          },
        ],
        run: async ({ args }) => {
          const { status } = await api(this.store, '/api/suggestions', {
            name: args['name'],
            city: args['city'],
            order: args['order'] ?? '',
            website: '',
          });
          this.notice.show(
            status === 201
              ? `Thanks. “${args['name']}” is on Joe's list.`
              : 'The suggestion did not send. Try again later.',
          );
        },
      }),
    ];
  }
}

declare module '@ember/service' {
  interface Registry {
    palette: PaletteService;
  }
}
