// The Vercel function (Node runtime, launcherType Nodejs): a (req, res) handler around Hono.
import { getRequestListener } from '@hono/node-server';
import { render } from '../app/ssr';
import { createServer } from './app';
import { neonRepo } from './data';
import { neonStore } from './community-store';

const app = createServer({
  render,
  repo: neonRepo(process.env.DATABASE_URL ?? ''),
  store: neonStore(process.env.DATABASE_URL ?? ''),
  env: process.env,
  assets: {
    styles: ['/scribe-palette.css', '/app.css'],
    scripts: ['/islands/client.js'],
  },
});

export default getRequestListener(app.fetch);
