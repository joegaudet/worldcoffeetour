// The Vercel function (Node runtime, launcherType Nodejs): a (req, res) handler around Hono.
import { getRequestListener } from '@hono/node-server';
import { render } from '../app/ssr';
import { createServer } from './app';
import { neonRepo } from './data';

const app = createServer({
  render,
  repo: neonRepo(process.env.DATABASE_URL ?? ''),
  env: process.env,
  assets: { styles: ['/app.css'], scripts: ['/islands/client.js'] },
});

export default getRequestListener(app.fetch);
