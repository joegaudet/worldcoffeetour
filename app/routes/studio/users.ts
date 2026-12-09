import Route from '@ember/routing/route';
import { service } from '@ember/service';
import type Store from 'worldcoffeetour/services/store';
import { api } from 'worldcoffeetour/utils/api';
import type { StudioUser } from '../../../server/users-store';
import type { Role } from '../../../server/studio-policy';
import type { NewStudioUser, UserResult } from '../../../studio/types';

type Answer = { user?: StudioUser; error?: string };

const resultOf = ({ status, data }: { status: number; data: Answer | null }) =>
  (status === 200 || status === 201) && data?.user
    ? ({ ok: true, user: data.user } as const)
    : ({
        ok: false,
        message: data?.error ?? `The server answered ${status}.`,
      } as const);

/** The users of the studio and their roles: the owner only (server/studio-api.ts). */
export default class StudioUsersRoute extends Route {
  @service declare store: Store;

  async model() {
    const { status, data } = await api<{ users: StudioUser[] }>(
      this.store,
      '/studio/api/users',
    );
    // The session ended (the API answers with the sign-in page): sign in again.
    if (status !== 200 || !data?.users) {
      location.assign(
        `/studio/login?next=${encodeURIComponent(location.pathname)}`,
      );
      return new Promise<never>(() => {});
    }
    const url = (id: string) => `/studio/api/users/${encodeURIComponent(id)}`;
    return {
      users: data.users,
      ui: this.modelFor('studio') as typeof import('../../../studio/index'),
      add: async (user: NewStudioUser): Promise<UserResult> =>
        resultOf(await api<Answer>(this.store, '/studio/api/users', user)),
      setRole: async (id: string, role: Role): Promise<UserResult> =>
        resultOf(await api<Answer>(this.store, url(id), { role }, 'PATCH')),
      remove: async (id: string): Promise<UserResult> => {
        const answer = await api<Answer & { ok?: boolean }>(
          this.store,
          url(id),
          {},
          'DELETE',
        );
        return answer.status === 200
          ? { ok: true, user: data.users.find((u) => u.id === id)! }
          : {
              ok: false,
              message:
                answer.data?.error ?? `The server answered ${answer.status}.`,
            };
      },
    };
  }
}
