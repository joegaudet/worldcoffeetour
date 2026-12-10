// The connection of the studio to the Interviewer (SERVER-NOTES.md of the Ask design): a token
// from the interview route, then the Foreman feed over Dovetail (SSE) for the events, and the
// Foreman JSON:API for the commands.
import {
  Connection,
  openDovetailDB,
  SyncClient,
  WriteQueue,
} from '@dovetail-ts/core';
import { SseTransport } from '@dovetail-ts/transport-sse';
import { ForemanFeed } from '@foreman-ts/ember';
import type { InterviewLink } from '../capture-page';
import { FOREMAN_BASE } from '../interview-types';

/** The answer of `POST /studio/api/posts/:id/interview`. */
interface Grant {
  session: string;
  user: string;
  token: string;
  expiresAt: string;
}

/** A new token a minute before the old one ends. */
const EARLY_MS = 60_000;

/**
 * The interview of a draft, or null when the server has no Interviewer (503) or refuses.
 * `grant` asks the interview route for a token; it runs again before each token ends.
 */
export async function connectInterview(
  grant: () => Promise<Grant | null>,
): Promise<InterviewLink | null> {
  let current = await grant();
  if (!current) return null;
  const token = async () => {
    if (current && Date.parse(current.expiresAt) - Date.now() < EARLY_MS)
      current = (await grant()) ?? current;
    return current?.token;
  };
  const connection = new Connection({
    transport: () =>
      new SseTransport({
        url: `${FOREMAN_BASE}/dovetail/sse`,
        headers: { Authorization: `Bearer ${current?.token ?? ''}` },
      }),
    getToken: token,
  });
  const feed = new ForemanFeed();
  const client = new SyncClient({
    connection,
    sink: feed.sink(),
    queue: new WriteQueue(await openDovetailDB()),
  });
  connection.connect();
  // The commands go over HTTP, so the page does not wait for the leader lock of another tab.
  void client.start().catch(() => connection.close());
  return {
    // The Foreman app is mounted at /studio: the feed adds /foreman/... to the base.
    connection: feed.connection({
      session: current.session,
      user: current.user,
      client,
      baseUrl: FOREMAN_BASE.replace(/\/foreman$/, ''),
      getToken: token,
    }),
    user: current.user,
    close: () => {
      void client.stop().finally(() => connection.close());
    },
  };
}
