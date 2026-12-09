// The Vercel function (Node runtime, launcherType Nodejs): a (req, res) handler around Hono.
import { getRequestListener } from '@hono/node-server';
import { waitUntil } from '@vercel/functions';
import { render } from '../app/ssr';
import { createServer } from './app';
import { neonRepo } from './data';
import { neonStore } from './community-store';
import { neonPasskeys } from './passkey-store';
import { neonPosts } from './posts-store';
import { blobFiles } from './blob-files';
import { composioSource, neonLedger, syncInstagram } from './ig-sync';
import { composioCall } from './ig-publish';
import { gatewayNarrator } from './narrate';
import { neonUsers } from './users-store';
import { startObserve } from './otel';

// Benchdog Observe, when BENCHDOG_OTLP_URL is set. It starts before the first request.
const otel = startObserve(process.env);

const db = process.env.DATABASE_URL ?? '';
const files = blobFiles(process.env.BLOB_READ_WRITE_TOKEN ?? '');
const posts = neonPosts(db);
const { COMPOSIO_API_KEY, COMPOSIO_USER_ID, COMPOSIO_INSTAGRAM_ACCOUNT } =
  process.env;
// Instagram through Composio, when the server has its settings.
const instagram =
  COMPOSIO_API_KEY && COMPOSIO_USER_ID && COMPOSIO_INSTAGRAM_ACCOUNT
    ? () =>
        syncInstagram({
          source: composioSource({
            apiKey: COMPOSIO_API_KEY,
            userId: COMPOSIO_USER_ID,
            accountId: COMPOSIO_INSTAGRAM_ACCOUNT,
            igUserId: process.env.INSTAGRAM_USER_ID ?? 'me',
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
        igUserId: process.env.INSTAGRAM_USER_ID ?? 'me',
        ledger: neonLedger(db),
      }
    : undefined;

const app = createServer({
  render,
  repo: neonRepo(process.env.DATABASE_URL ?? ''),
  store: neonStore(process.env.DATABASE_URL ?? ''),
  passkeys: neonPasskeys(process.env.DATABASE_URL ?? ''),
  users: neonUsers(db),
  ...(otel ? { otel, afterResponse: waitUntil } : {}),
  posts,
  files,
  ...(instagram ? { instagram } : {}),
  ...(publisher ? { publisher } : {}),
  // The AI Gateway signs in with the OIDC token of the deployment.
  narrator: gatewayNarrator,
  env: process.env,
  assets: {
    styles: ['/scribe-palette.css', '/app.css'],
    scripts: ['/islands/client.js'],
  },
});

export default getRequestListener(app.fetch);
