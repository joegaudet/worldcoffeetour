import Route from '@ember/routing/route';
import { service } from '@ember/service';
import type Store from 'worldcoffeetour/services/store';
import { api } from 'worldcoffeetour/utils/api';
import type { AccountResult } from '../../../studio/types';

const resultOf = ({
  status,
  data,
}: {
  status: number;
  data: { error?: string } | null;
}): AccountResult =>
  status === 200
    ? { ok: true }
    : { ok: false, message: data?.error ?? `The server answered ${status}.` };

/** The password of the signed-in user (server/studio-auth.ts). */
export default class StudioAccountRoute extends Route {
  @service declare store: Store;

  model() {
    return {
      ui: this.modelFor('studio') as typeof import('../../../studio/index'),
      changePassword: async (current: string, password: string) =>
        resultOf(
          await api<{ error?: string }>(this.store, '/studio/api/me/password', {
            current,
            password,
          }),
        ),
      signOutEverywhere: async () => {
        const answer = resultOf(
          await api<{ error?: string }>(
            this.store,
            '/studio/api/me/sign-out-everywhere',
            {},
          ),
        );
        // This session ended too: the sign-in page comes next.
        if (answer.ok) location.assign('/studio/login');
        return answer;
      },
    };
  }
}
