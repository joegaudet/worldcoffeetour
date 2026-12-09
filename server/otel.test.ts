import { afterEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import type { Render } from '@veneer-ts/ssr';
import type { BenchdogOtel } from '@benchdog-ts/otel';
import { createServer } from './app';
import { memoryStore } from './community-store';
import { requestSpans, rumTag, startObserve } from './otel';

type Exporter = NonNullable<
  NonNullable<Parameters<typeof startObserve>[1]>['spanExporter']
>;
type Exported = Parameters<Exporter['export']>[0];

/** An OTLP exporter in memory: the spans of the tests. */
function memoryExporter() {
  const spans: Exported = [];
  return {
    spans,
    exporter: {
      export(batch: Exported, done: (r: { code: 0 }) => void) {
        spans.push(...batch);
        done({ code: 0 });
      },
      shutdown: () => Promise.resolve(),
    },
  };
}

/** The error records go nowhere: the span tests do not read them. */
const noLogs = {
  export: (_: unknown, done: (r: { code: 0 }) => void) => done({ code: 0 }),
  shutdown: () => Promise.resolve(),
};

let otel: BenchdogOtel | null = null;
afterEach(async () => {
  await otel?.shutdown();
  otel = null;
});

describe('server monitoring', () => {
  it('starts nothing when BENCHDOG_OTLP_URL is not set', () => {
    expect(startObserve({})).toBeNull();
    expect(rumTag({})).toBe('');
  });

  it('makes a server span for each request, named by its route, with the status', async () => {
    const { spans, exporter } = memoryExporter();
    otel = startObserve(
      { BENCHDOG_OTLP_URL: 'http://collector.test' },
      { spanExporter: exporter, logExporter: noLogs, batch: false },
    )!;
    const after = vi.fn((p: Promise<void>) => void p);
    const app = new Hono()
      .use(requestSpans(otel, after))
      .get('/coffee/:slug', (c) => c.text('ok'))
      .get('/boom', () => {
        // As a database error: its text can hold the values of a row.
        throw new Error('The cup broke: Key (email)=(ana@example.com)');
      });
    expect((await app.request('/coffee/le-k')).status).toBe(200);
    expect((await app.request('/boom')).status).toBe(500);
    await otel.flush();
    expect(after).toHaveBeenCalledTimes(2);
    const [page, boom] = spans;
    expect(page?.name).toBe('GET /coffee/:slug');
    expect(page?.kind).toBe(1); // SERVER
    expect(page?.attributes).toMatchObject({
      'http.request.method': 'GET',
      'http.route': '/coffee/:slug',
      'http.response.status_code': 200,
    });
    expect(boom?.status.code).toBe(2); // ERROR
    expect(boom?.events.map((e) => e.name)).toContain('exception');
    // The type and a safe message, never the text of the error (it can hold data).
    const exception = boom?.events.find((e) => e.name === 'exception');
    expect(exception?.attributes).toMatchObject({
      'exception.type': 'Error',
      'exception.message': 'GET /boom failed',
    });
    expect(
      JSON.stringify([boom?.attributes, boom?.events, boom?.status]),
    ).not.toContain('ana@example.com');
  });

  it('gives `after` a promise that does not reject when the collector refuses the export', async () => {
    const given: Promise<void>[] = [];
    const refused = {
      flush: () => Promise.reject(new Error('The collector refused')),
    };
    const app = new Hono()
      .use(requestSpans(refused, (p) => given.push(p)))
      .get('/x', (c) => c.text('ok'));
    expect((await app.request('/x')).status).toBe(200);
    expect(given).toHaveLength(1);
    await expect(given[0]).resolves.toBeUndefined();
  });

  it('keeps the page up when a real exporter fails', async () => {
    otel = startObserve(
      { BENCHDOG_OTLP_URL: 'http://collector.test' },
      {
        spanExporter: {
          export: (_: unknown, done: (r: { code: 1; error: Error }) => void) =>
            done({ code: 1, error: new Error('503 from the collector') }),
          shutdown: () => Promise.resolve(),
        },
        logExporter: noLogs,
        batch: false,
      },
    )!;
    const given: Promise<void>[] = [];
    const app = new Hono()
      .use(requestSpans(otel, (p) => given.push(p)))
      .get('/x', (c) => c.text('ok'));
    expect((await app.request('/x')).status).toBe(200);
    await expect(given[0]).resolves.toBeUndefined();
  });

  it('continues the trace of the browser (traceparent)', async () => {
    const { spans, exporter } = memoryExporter();
    otel = startObserve(
      { BENCHDOG_OTLP_URL: 'http://collector.test' },
      { spanExporter: exporter, logExporter: noLogs, batch: false },
    )!;
    const app = new Hono()
      .use(requestSpans(otel))
      .get('/x', (c) => c.text('ok'));
    const trace = '0af7651916cd43dd8448eb211c80319c';
    await app.request('/x', {
      headers: { traceparent: `00-${trace}-b7ad6b7169203331-01` },
    });
    await otel.flush();
    expect(spans[0]?.spanContext().traceId).toBe(trace);
  });

  it('puts the RUM script in the reader pages only when the URL is set, and never in the studio', async () => {
    const env = {
      STUDIO_PASSWORD: 'pw',
      STUDIO_API_TOKEN: 'token',
      IP_HASH_SALT: 'salt',
      STUDIO_SESSION_SECRET: 'secret',
      BENCHDOG_OTLP_URL: 'https://otel.example/"x',
      BENCHDOG_ENVIRONMENT: 'production',
    };
    const tag = rumTag(env);
    expect(tag).toContain('src="/islands/rum.js"');
    expect(tag).toContain(
      'data-benchdog-endpoint="https://otel.example/&quot;x"',
    );
    expect(tag).toContain('data-benchdog-environment="production"');
    const render = vi.fn<Render>(() =>
      Promise.resolve({
        status: 200,
        head: '',
        body: '',
        headers: {},
        state: { url: '/', props: {} },
      }),
    );
    const app = createServer({
      render,
      env,
      repo: { loadTour: () => Promise.resolve([]) },
      store: memoryStore(),
    });
    expect(await (await app.request('/')).text()).toContain('/islands/rum.js');
    const studio = await app.request('/studio', {
      headers: { authorization: 'Bearer token' },
    });
    expect(studio.status).toBe(200);
    expect(await studio.text()).not.toContain('/islands/rum.js');
  });
});
