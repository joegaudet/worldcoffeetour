// The Node server of the site, for Railway: the files of static/ (the islands, the styles and
// public/), then the Hono server. `node scripts/build.mjs railway` builds it to dist-railway/.
//   cd dist-railway && PORT=3000 node server/node.mjs
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { startObserve } from './otel';
import { siteServer } from './site';
import { closePools } from './sql';

// Benchdog Observe, when BENCHDOG_OTLP_URL is set. Each request starts a flush and does not wait
// for it (no waitUntil: the Node server stays up). The shutdown flushes the rest.
const otel = startObserve(process.env);

const app = new Hono()
  .use(serveStatic({ root: process.env.STATIC_ROOT ?? 'static' }))
  .route(
    '/',
    siteServer(process.env, otel ? { otel } : {}, { interviewer: true }),
  );

// `::` takes IPv4 and IPv6: the cron services call over the private network of Railway (IPv6).
const server = serve({
  fetch: app.fetch,
  port: Number(process.env.PORT ?? 3000),
  hostname: '::',
});

// Railway sends SIGTERM before it stops the old deploy: end the requests, then the exports.
for (const signal of ['SIGTERM', 'SIGINT'])
  process.once(signal, () => {
    server.close(() => {
      void Promise.allSettled([otel?.shutdown(), closePools()]).then(() =>
        process.exit(0),
      );
    });
  });
