import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';

/** The data of one studio page. It changes when the new data comes from the server. */
export class Live<T> {
  @tracked value: T;

  constructor(value: T) {
    this.value = value;
  }
}

/**
 * The last data of each studio list, by its address. A page that the user saw before shows at
 * once with that data, and takes the new data when the server answers. So a press on a tab of
 * the rail does not wait for the server.
 */
export default class StudioListsService extends Service {
  #last = new Map<string, unknown>();
  /** How far the posts list is scrolled: Back from a post shows the list at the same place. */
  postsScroll = 0;
  /** How many cards of the posts list are made: Back from a post makes the same count. */
  postsShown = 30;

  /**
   * The data of `key`. The first time, it waits for `load`. After that, it gives the last data
   * at once and loads again. `load` gives `undefined` when it cannot answer (the session ended).
   */
  async read<T>(
    key: string,
    load: () => Promise<T | undefined>,
  ): Promise<Live<T> | undefined> {
    if (this.#last.has(key)) {
      const live = new Live(this.#last.get(key) as T);
      void load().then((fresh) => {
        if (fresh === undefined) return;
        this.#last.set(key, fresh);
        live.value = fresh;
      });
      return live;
    }
    const first = await load();
    if (first === undefined) return undefined;
    this.#last.set(key, first);
    return new Live(first);
  }

  /** Loads `key` now if it was never read, so the first press on its tab does not wait. */
  warm<T>(key: string, load: () => Promise<T | undefined>): void {
    if (!this.#last.has(key)) void this.read(key, load);
  }

  /** Forgets the data: after a write, the next read waits for the server. */
  clear(): void {
    this.#last.clear();
  }
}

declare module '@ember/service' {
  interface Registry {
    'studio-lists': StudioListsService;
  }
}
