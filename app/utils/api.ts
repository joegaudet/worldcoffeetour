// JSON requests to the site's own API (server/api.ts), through the WarpDrive request manager.
// The API answers plain JSON, not JSON:API resources, so the request does not use the cache.
import { SkipCache } from '@warp-drive/core/types/request';
import type Store from 'worldcoffeetour/services/store';

export interface ApiAnswer<T> {
  status: number;
  data: T | null;
}

/** The words for an answer that has no words of its own. */
export const serverError = (status: number) =>
  status === 0
    ? 'No connection. Try again.'
    : `Something broke on the server (${status}). Try again.`;

export async function api<T>(
  store: Store,
  url: string,
  body?: unknown,
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE' = 'POST',
): Promise<ApiAnswer<T>> {
  try {
    const result = await store.requestManager.request<T>({
      url,
      headers: new Headers({ 'content-type': 'application/json' }),
      // WarpDrive refuses `body: null`: a GET has no body key.
      ...(body === undefined
        ? { method: 'GET' as const }
        : { method, body: JSON.stringify(body) }),
      cacheOptions: { [SkipCache]: true },
    });
    return { status: result.response?.status ?? 200, data: result.content };
  } catch (caught) {
    // The fetch handler throws for an error status, with the parsed body as `content`.
    const error = caught as { status?: number; content?: unknown };
    return {
      status: error.status ?? 0,
      data: (error.content ?? null) as T | null,
    };
  }
}
