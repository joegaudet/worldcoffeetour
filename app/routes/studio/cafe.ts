import Route from '@ember/routing/route';
import { service } from '@ember/service';
import type Store from 'worldcoffeetour/services/store';
import { api } from 'worldcoffeetour/utils/api';
import type { CafeDetail, CafeInput } from '../../../server/posts-store';
import type { CafeResult } from '../../../studio/types';

type Answer = {
  cafe?: CafeDetail;
  error?: string;
  errors?: { path: string; message: string }[];
};

/** The words of a refused cafe save: the error and the fields that it names. */
function resultOf({
  status,
  data,
}: {
  status: number;
  data: Answer | null;
}): CafeResult {
  if (status >= 200 && status < 300 && data?.cafe)
    return { ok: true, cafe: data.cafe };
  const fields = (data?.errors ?? []).map(
    (e) => `${e.path.slice(1)}: ${e.message}`,
  );
  const message = data?.error ?? `The server answered ${status}.`;
  return {
    ok: false,
    message: fields.length ? `${message} (${fields.join('; ')})` : message,
  };
}

/** One cafe in the studio (server/studio-api.ts). */
export default class StudioCafeRoute extends Route {
  @service declare store: Store;

  async model({ id }: { id: string }) {
    const url = `/studio/api/cafes/${encodeURIComponent(id)}`;
    const answer = await api<Answer>(this.store, url);
    if (answer.status === 404) throw new Error(`No cafe has the id ${id}.`);
    const first = resultOf(answer);
    if (!first.ok) {
      // The session ended (the API answers with the sign-in page): sign in again.
      location.assign(
        `/studio/login?next=${encodeURIComponent(location.pathname)}`,
      );
      return new Promise<never>(() => {});
    }
    return {
      cafe: first.cafe,
      ui: this.modelFor('studio') as typeof import('../../../studio/index'),
      save: async (input: CafeInput) =>
        resultOf(await api<Answer>(this.store, url, input, 'PUT')),
    };
  }
}
