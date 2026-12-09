// The Vercel function (Node runtime, launcherType Nodejs): a (req, res) handler around Hono.
import { getRequestListener } from '@hono/node-server';
import { waitUntil } from '@vercel/functions';
import { startObserve } from './otel';
import { siteServer } from './site';

// Benchdog Observe, when BENCHDOG_OTLP_URL is set. It starts before the first request.
const otel = startObserve(process.env);

export default getRequestListener(
  siteServer(process.env, otel ? { otel, afterResponse: waitUntil } : {}).fetch,
);
