// The Vercel function (Node runtime, launcherType Nodejs): a (req, res) handler around Hono.
import { getRequestListener } from '@hono/node-server';
import { render } from '../app/ssr';
import { createServer } from './app';
import { neonRepo } from './data';
import { neonStore } from './community-store';
import { neonPasskeys } from './passkey-store';
import { neonPosts } from './posts-store';
import { blobFiles } from './blob-files';

const app = createServer({
  render,
  repo: neonRepo(process.env.DATABASE_URL ?? ''),
  store: neonStore(process.env.DATABASE_URL ?? ''),
  passkeys: neonPasskeys(process.env.DATABASE_URL ?? ''),
  posts: neonPosts(process.env.DATABASE_URL ?? ''),
  files: blobFiles(process.env.BLOB_READ_WRITE_TOKEN ?? ''),
  env: process.env,
  assets: {
    styles: ['/scribe-palette.css', '/app.css'],
    scripts: ['/islands/client.js'],
  },
});

export default getRequestListener(app.fetch);
