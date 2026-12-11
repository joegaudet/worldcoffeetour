// The server of the site from the env, for both entries: the Vercel function (server/vercel.ts)
// and the Node server of Railway (server/node.ts). The env chooses the stores: a Neon or a plain
// Postgres URL (server/sql.ts), and a bucket or Vercel Blob for the photos.
import { render } from '../app/ssr';
import { createServer, type ServerOptions } from './app';
import { neonRepo } from './data';
import { neonStore } from './community-store';
import { neonPasskeys } from './passkey-store';
import { neonPosts } from './posts-store';
import { blobFiles, readableUrl } from './blob-files';
import { bucketFiles, hasBucket } from './bucket-files';
import { composioSource, neonLedger, syncInstagram } from './ig-sync';
import { composioCall } from './ig-publish';
import { gatewayNarrator } from './narrate';
import {
  createInterviewer,
  gatewayProvider,
  shrinkPhotos,
} from './interviewer';
import { neonUsers } from './users-store';

export function siteServer(
  env: NodeJS.ProcessEnv,
  observe: Pick<ServerOptions, 'otel' | 'afterResponse'> = {},
  /** The Interviewer of the Ask phase needs a process that stays up: Node (Railway) only. */
  host: { interviewer?: boolean } = {},
) {
  const db = env.DATABASE_URL ?? '';
  const files = hasBucket(env)
    ? bucketFiles(env)
    : blobFiles(env.BLOB_READ_WRITE_TOKEN ?? '');
  const posts = neonPosts(db);
  const { COMPOSIO_API_KEY, COMPOSIO_USER_ID, COMPOSIO_INSTAGRAM_ACCOUNT } =
    env;
  // Instagram through Composio, when the server has its settings.
  const instagram =
    COMPOSIO_API_KEY && COMPOSIO_USER_ID && COMPOSIO_INSTAGRAM_ACCOUNT
      ? () =>
          syncInstagram({
            source: composioSource({
              apiKey: COMPOSIO_API_KEY,
              userId: COMPOSIO_USER_ID,
              accountId: COMPOSIO_INSTAGRAM_ACCOUNT,
              igUserId: env.INSTAGRAM_USER_ID ?? 'me',
            }),
            ledger: neonLedger(db),
            posts,
            copy: (source, pathname) => files.copy(source, pathname),
          })
      : undefined;

  // The publish to Instagram uses the same Composio account as the sync.
  const publisher =
    COMPOSIO_API_KEY && COMPOSIO_USER_ID && COMPOSIO_INSTAGRAM_ACCOUNT
      ? {
          call: composioCall({
            apiKey: COMPOSIO_API_KEY,
            userId: COMPOSIO_USER_ID,
            accountId: COMPOSIO_INSTAGRAM_ACCOUNT,
          }),
          igUserId: env.INSTAGRAM_USER_ID ?? 'me',
          ledger: neonLedger(db),
        }
      : undefined;

  // The Ask phase: the model through the AI Gateway (no OIDC token on Railway), and the photos
  // through signed reads (the bucket is private).
  const { AI_GATEWAY_API_KEY, STUDIO_SESSION_SECRET } = env;
  const http = globalThis.fetch;
  const interviewer =
    host.interviewer && AI_GATEWAY_API_KEY && STUDIO_SESSION_SECRET
      ? createInterviewer({
          posts,
          provider: gatewayProvider(AI_GATEWAY_API_KEY),
          secret: STUDIO_SESSION_SECRET,
          narrator: gatewayNarrator,
          readPhoto: shrinkPhotos({
            http: async (url) => http(await readableUrl(files, url)),
          }),
        })
      : undefined;

  return createServer({
    render,
    repo: neonRepo(db),
    store: neonStore(db),
    passkeys: neonPasskeys(db),
    users: neonUsers(db),
    ...observe,
    posts,
    files,
    ...(instagram ? { instagram } : {}),
    ...(publisher ? { publisher } : {}),
    ...(interviewer ? { interviewer } : {}),
    // The AI Gateway signs in with the OIDC token of a Vercel deployment, else AI_GATEWAY_API_KEY.
    narrator: gatewayNarrator,
    env,
    assets: {
      styles: ['/scribe-palette.css', '/app.css'],
      scripts: ['/islands/client.js'],
    },
  });
}
