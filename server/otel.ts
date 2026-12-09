// Benchdog Observe for the site: OpenTelemetry traces, logs and error issues of the server, and
// the RUM script of the browser. Both go to the OTLP endpoint of BENCHDOG_OTLP_URL. With no URL,
// nothing starts: no SDK, no middleware, and no script in the pages.
import type { MiddlewareHandler } from 'hono';
import { routePath } from 'hono/route';
import { SpanKind, SpanStatusCode, trace } from '@opentelemetry/api';
import {
  startBenchdogOtel,
  withIncomingContext,
  type BenchdogOtel,
  type BenchdogOtelOptions,
} from '@benchdog-ts/otel';

export interface ObserveEnv {
  /** The OTLP/HTTP base URL of the Benchdog Collector. Unset: no monitoring. */
  BENCHDOG_OTLP_URL?: string;
  /** The Benchdog environment. Default: VERCEL_ENV, else `development`. */
  BENCHDOG_ENVIRONMENT?: string;
  VERCEL_ENV?: string;
  /** The release: the commit of the Vercel deployment. */
  VERCEL_GIT_COMMIT_SHA?: string;
}

const SERVICE = 'worldcoffeetour';
const environmentOf = (env: ObserveEnv) =>
  env.BENCHDOG_ENVIRONMENT ?? env.VERCEL_ENV ?? 'development';

/** Starts the OpenTelemetry SDK, or gives null when BENCHDOG_OTLP_URL is not set. */
export function startObserve(
  env: ObserveEnv,
  options: Partial<BenchdogOtelOptions> = {},
): BenchdogOtel | null {
  if (!env.BENCHDOG_OTLP_URL) return null;
  return startBenchdogOtel({
    service: SERVICE,
    environment: environmentOf(env),
    endpoint: env.BENCHDOG_OTLP_URL,
    repositoryUrl: 'https://github.com/joegaudet/worldcoffeetour',
    ...(env.VERCEL_GIT_COMMIT_SHA
      ? {
          release: env.VERCEL_GIT_COMMIT_SHA,
          commit: env.VERCEL_GIT_COMMIT_SHA,
        }
      : {}),
    ...options,
  });
}

/**
 * A server span for each request, in the trace of the browser when it sends `traceparent`. The
 * site has no http instrumentation (one bundle on Vercel), so this middleware makes the entry
 * span. An error of a route goes on the span as an exception: Benchdog makes an issue of it.
 * After the response, `after` gets the export (on Vercel: `waitUntil`, so the function stays up
 * until the spans are out).
 */
export function requestSpans(
  otel: Pick<BenchdogOtel, 'flush'>,
  after: (exported: Promise<void>) => void = (p) => void p,
): MiddlewareHandler {
  return (c, next) =>
    withIncomingContext(Object.fromEntries(c.req.raw.headers), () =>
      trace.getTracer(SERVICE).startActiveSpan(
        `${c.req.method} ${c.req.path}`,
        {
          kind: SpanKind.SERVER,
          attributes: {
            'http.request.method': c.req.method,
            'url.path': c.req.path,
          },
        },
        async (span) => {
          try {
            await next();
            // The route, not the path, so the span names stay few (/coffee/:slug).
            const route = routePath(c, -1);
            span.updateName(`${c.req.method} ${route}`);
            span.setAttributes({
              'http.route': route,
              'http.response.status_code': c.res.status,
            });
            if (c.error)
              span.recordException(
                safeException(c.error, `${c.req.method} ${route} failed`),
              );
            if (c.res.status >= 500)
              span.setStatus({ code: SpanStatusCode.ERROR });
          } finally {
            span.end();
            // A failed export must not fail the request or become an unhandled rejection.
            after(otel.flush().catch(() => {}));
          }
        },
      ),
    );
}

/**
 * The error as the span keeps it: its type, a message with no data, and the stack frames. The
 * text of an error (for example of Postgres) can hold the values of a row, so it stays out.
 */
export function safeException(
  error: Error,
  message: string,
): { name: string; message: string; stack: string } {
  const frames = (error.stack ?? '')
    .split('\n')
    .filter((line) => /^\s+at /.test(line));
  return {
    name: error.name,
    message,
    stack: [`${error.name}: ${message}`, ...frames].join('\n'),
  };
}

const attr = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * The RUM script of the pages (client/rum.ts), with its settings in data attributes. Empty when
 * BENCHDOG_OTLP_URL is not set. The script loads after the page, as a module.
 */
export function rumTag(env: ObserveEnv): string {
  if (!env.BENCHDOG_OTLP_URL) return '';
  const release = env.VERCEL_GIT_COMMIT_SHA
    ? ` data-benchdog-release="${attr(env.VERCEL_GIT_COMMIT_SHA)}"`
    : '';
  return `<script type="module" src="/islands/rum.js" data-benchdog-endpoint="${attr(env.BENCHDOG_OTLP_URL)}" data-benchdog-environment="${attr(environmentOf(env))}"${release}></script>`;
}
