// The Hono server: reader pages through Veneer, the studio behind its sign-in, and /health.
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { createVeneer } from '@veneer-ts/hono';
import type { Render } from '@veneer-ts/ssr';
import type { Repo } from './data';
import { createApi } from './api';
import { decisionsFor, type Authz } from '@benchdog-ts/authz';
import { honoServerTiming, type BenchdogOtel } from '@benchdog-ts/otel';
import { requestSpans, rumTag, type ObserveEnv } from './otel';
import { createStudioAuth, same } from './studio-auth';
import {
  ICON_LINKS,
  STUDIO_APP_TAGS,
  STUDIO_BOOT,
  STUDIO_SHELL_SCRIPT,
} from './head-tags';
import { STUDIO_CHECKS, studioAuthz } from './studio-policy';
import { memoryUsers, type UsersStore } from './users-store';
import * as simpleWebAuthn from '@simplewebauthn/server';
import { createPasskeys, type WebAuthn } from './passkeys';
import { memoryPasskeys, type PasskeyStore } from './passkey-store';
import { memoryPosts, type PostsStore } from './posts-store';
import type { PhotoFiles } from './blob-files';
import { PHOTO_KEY } from './photo-rules';
import { NO_INSTAGRAM, type IgLedger, type SyncResult } from './ig-sync';
import type { IgCall } from './ig-publish';
import type { Narrator } from './narrate';
import type { Interviewer } from './interviewer';
import { createStudioApi, publishDue } from './studio-api';
import type { CommunityStore } from './community-store';
import { buildTour, type TourStop } from '../app/utils/tour';

/**
 * Sets the theme before the first paint: the saved choice, else the system setting. The theme
 * service (app/services/theme.ts) reads the same key.
 */
export const THEME_SCRIPT =
  '<script>document.documentElement.dataset.theme=localStorage.getItem("wct-theme")??(matchMedia("(prefers-color-scheme: light)").matches?"light":"dark")</script>';

/** The passport stamp logo as the tab and home screen icons (rendered from the stamp SVG with Playwright). */
export { ICON_LINKS } from './head-tags';

/** The picture of a link preview: the passport stamp card (public/og.png, 1200 × 630). */
const STAMP_CARD = [
  '<meta property="og:image" content="https://worldcoffeetour.com/og.png">',
  '<meta property="og:image:width" content="1200">',
  '<meta property="og:image:height" content="630">',
  '<meta property="og:image:alt" content="The World Coffee Tour passport stamp">',
].join('');

/** The link preview of the site. A stop has its own (`stopMeta`). */
export const SHARE_META = [
  '<meta property="og:type" content="website">',
  '<meta property="og:site_name" content="World Coffee Tour">',
  '<meta property="og:title" content="World Coffee Tour">',
  '<meta property="og:description" content="Joe\'s honest reviews of a coffee in every city he visits, on a globe.">',
  '<meta name="twitter:card" content="summary_large_image">',
  STAMP_CARD,
].join('');

const attribute = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** The link preview of one stop: its name, its words and its first photo. */
function stopMeta(stop: TourStop): string {
  const words = stop.caption.replace(/\s+/g, ' ').trim();
  const about =
    words.length > 200 ? `${words.slice(0, 199).trimEnd()}…` : words;
  const [photo] = stop.photos;
  const tags = [
    '<meta property="og:type" content="article">',
    '<meta property="og:site_name" content="World Coffee Tour">',
    `<meta property="og:title" content="${attribute(`${stop.title}, ${stop.city}`)}">`,
    ...(about
      ? [`<meta property="og:description" content="${attribute(about)}">`]
      : []),
    '<meta name="twitter:card" content="summary_large_image">',
  ];
  return (
    tags.join('') +
    (photo?.startsWith('https://')
      ? `<meta property="og:image" content="${attribute(photo)}">`
      : STAMP_CARD)
  );
}

const TOUR_TTL_MS = 60_000;

/**
 * The page of the studio app: the theme, the styles and the app script, and a body with only the
 * authz decisions of the user (`<!--decisions-->`, see `withDecisions`).
 */
function studioShell(assets: ServerOptions['assets']): string {
  const styles = (assets?.styles ?? [])
    .map((href) => `<link rel="stylesheet" href="${href}">`)
    .join('');
  const scripts = (assets?.scripts ?? [])
    .map((src) => `<script type="module" src="${src}"></script>`)
    .join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, shrink-to-fit=no, viewport-fit=cover"><title>Studio · World Coffee Tour</title>${THEME_SCRIPT}${STUDIO_SHELL_SCRIPT}${ICON_LINKS}${STUDIO_APP_TAGS}${styles}</head><body>${STUDIO_BOOT}<!--decisions-->${scripts}</body></html>`;
}

/** JSON in a script tag: a `<` in a user name cannot end the script. */
const jsonScript = (id: string, value: unknown) =>
  `<script type="application/json" id="${id}">${JSON.stringify(value).replace(/</g, '\\u003c')}</script>`;

/** The authz decisions (the format of @benchdog-ts/authz) and the user, for studio/authz.ts. */
const withDecisions = (shell: string, decisions: unknown, user: unknown) =>
  shell.replace(
    '<!--decisions-->',
    jsonScript('benchdog-authz', decisions) + jsonScript('studio-user', user),
  );

/** True when the tour has the page of this path. */
function exists(tour: ReturnType<typeof buildTour>, pathname: string): boolean {
  const [, kind, id = '', rest] =
    /^\/(?:([a-z]+)\/([^/]+)(\/?))?$/.exec(pathname) ?? [];
  if (pathname === '/' || pathname === '/about') return true;
  if (kind === 'coffee') return rest === '/' && tour.bySlug.has(id);
  if (kind === 'region') return tour.regions.some((r) => r.id === id);
  if (kind === 'city') return tour.cities.some((x) => x.id === id);
  if (kind === 'trip') return tour.trips.some((t) => t.id === id);
  return false;
}

export interface Env extends ObserveEnv {
  STUDIO_PASSWORD?: string;
  STUDIO_API_TOKEN?: string;
  /** The salt of the IP hashes of the rate limits (server/api.ts, server/studio-auth.ts). */
  IP_HASH_SALT?: string;
  /** Signs the studio session cookie. */
  STUDIO_SESSION_SECRET?: string;
  /** Vercel sends it to the cron routes (Authorization: Bearer). */
  CRON_SECRET?: string;
}

export interface ServerOptions {
  render: Render;
  repo: Repo;
  /** Comments and suggestions. */
  store: CommunityStore;
  /** The studio users and their roles. Default: Joe as the owner, in memory. */
  users?: UsersStore;
  /** The checks of the studio policy. Default: the policy, with the tracer of `otel`. */
  authz?: Authz;
  /** Benchdog Observe (server/otel.ts). Default: none, no spans. */
  otel?: Pick<BenchdogOtel, 'flush' | 'tracer'>;
  /** Keeps the function up until a promise ends (Vercel's `waitUntil`), for the span export. */
  afterResponse?: (work: Promise<void>) => void;
  /** The passkeys of the studio sign-in. Default: none, in memory. */
  passkeys?: PasskeyStore;
  /** The WebAuthn checks. Default: @simplewebauthn/server. */
  webauthn?: WebAuthn;
  /** The posts of the studio. Default: none, in memory. */
  posts?: PostsStore;
  /** The Blob store of the studio photos. Default: none. */
  files?: PhotoFiles;
  /** Runs the Instagram sync (server/ig-sync.ts). Default: none, not set up. */
  instagram?: () => Promise<SyncResult>;
  /** Speech to text and the polish of a capture (server/narrate.ts). Default: none. */
  narrator?: Narrator;
  /** The Interviewer of the Ask phase (server/interviewer.ts), on a Node host. Default: none. */
  interviewer?: Interviewer;
  /** The publish to Instagram (server/ig-publish.ts). Default: none, not set up. */
  publisher?: { call: IgCall; igUserId: string; ledger: IgLedger };
  env: Env;
  /** Tags of the browser build, from the Vite manifest. */
  assets?: { styles?: string[]; scripts?: string[]; head?: string };
}

function required(env: Env, name: keyof Env): string {
  const value = env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

export function createServer({
  render,
  repo,
  store,
  users = memoryUsers(),
  otel,
  afterResponse,
  authz = studioAuthz(otel?.tracer),
  passkeys = memoryPasskeys(),
  webauthn = simpleWebAuthn,
  posts = memoryPosts([]),
  files,
  instagram,
  narrator,
  interviewer,
  publisher,
  env,
  assets,
}: ServerOptions) {
  const salt = required(env, 'IP_HASH_SALT');
  const auth = createStudioAuth({
    password: required(env, 'STUDIO_PASSWORD'),
    token: required(env, 'STUDIO_API_TOKEN'),
    secret: required(env, 'STUDIO_SESSION_SECRET'),
    store,
    salt,
    users,
  });
  const passkeySignIn = createPasskeys({
    keys: passkeys,
    webauthn,
    secret: required(env, 'STUDIO_SESSION_SECRET'),
    store,
    salt,
    startSession: auth.startSession,
  });
  const veneer = createVeneer({
    render,
    lang: 'en',
    assets: {
      ...assets,
      head: `${THEME_SCRIPT}${ICON_LINKS}${SHARE_META}${rumTag(env)}${assets?.head ?? ''}`,
    },
    fallback: false,
  });

  // The whole tour is in the props of each page (the browser keeps it in the tour service, so
  // a route change needs no request). One load serves the pages of one minute.
  let cached: { at: number; stops: Promise<TourStop[]> } | null = null;
  const tour = () => {
    if (!cached || Date.now() - cached.at > TOUR_TTL_MS)
      cached = { at: Date.now(), stops: repo.loadTour() };
    // A load that failed is not kept: the next page tries again.
    cached.stops.catch(() => (cached = null));
    return cached.stops;
  };

  const app = new Hono();

  if (otel) {
    app.use(requestSpans(otel, afterResponse));
    // The page load of the browser joins the trace of its HTML (Server-Timing).
    app.use(honoServerTiming());
  }

  app.get('/health', (c) => c.json({ ok: true }));

  // A photo in the bucket (server/bucket-files.ts): a redirect to a signed read, so the file comes
  // from the bucket. The signed URL stays the same for its hour, so the redirect can stay an hour.
  app.get('/photos/*', async (c) => {
    const key = c.req.path.slice('/photos/'.length);
    if (!files?.signedUrl || !PHOTO_KEY.test(key)) return c.notFound();
    c.header('Cache-Control', 'public, max-age=3600');
    return c.redirect(await files.signedUrl(key), 302);
  });

  // The studio: nothing behind the sign-in may stay in a cache (Vercel's edge or the browser).
  const noStore: MiddlewareHandler = async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  };
  app.use('/studio', noStore);
  app.use('/studio/*', noStore);
  // The sign-in page and the sign-out come before the guard; all else needs a session or the token.
  app.route('/studio', auth.routes);
  app.route('/studio', passkeySignIn.signIn);
  app.use('/studio', auth.guard);
  app.use('/studio/*', auth.guard);
  app.route('/studio', passkeySignIn.manage);
  app.get('/studio/api/whoami', (c) => c.json({ ok: true, user: c.var.user }));
  app.route('/studio/api', auth.me);
  app.route(
    '/studio/api',
    createStudioApi({
      authz,
      users,
      posts,
      files,
      instagram,
      comments: store,
      narrator,
      interviewer,
      publisher,
      onChange: () => (cached = null),
    }),
  );
  // The Foreman API of the Interviewer, at FOREMAN_BASE (/studio/foreman), behind the sign-in.
  // Its own routes check the Foreman token of the draft (server/interviewer.ts).
  if (interviewer) app.route('/studio', interviewer.foreman.app);
  // The other studio pages are the Ember app, in the browser only: no server render, no tour.
  // No RUM in the studio: its pages show the data of the team (reader pages only).
  const shell = studioShell(assets);
  const studioPage = async (c: Context) =>
    c.html(
      withDecisions(
        shell,
        await decisionsFor(authz, c.var.principal, STUDIO_CHECKS),
        c.var.user,
      ),
    );
  app.get('/studio', studioPage);
  app.get('/studio/*', studioPage);

  // The daily Instagram sync (the crons of scripts/build.mjs). Vercel sends the cron secret.
  app.get('/api/cron/instagram', async (c) => {
    const header = c.req.header('authorization') ?? '';
    if (!env.CRON_SECRET || !same(header, `Bearer ${env.CRON_SECRET}`))
      return c.json({ error: 'No.' }, 401);
    if (!instagram) return c.json({ error: NO_INSTAGRAM }, 503);
    const result = await instagram();
    if (result.added.length) cached = null;
    return c.json(result);
  });

  // "Post later": publishes the drafts whose time has come (the schedules of scripts/build.mjs,
  // every 15 minutes). Vercel sends the cron secret.
  app.get('/api/cron/publish', async (c) => {
    const header = c.req.header('authorization') ?? '';
    if (!env.CRON_SECRET || !same(header, `Bearer ${env.CRON_SECRET}`))
      return c.json({ error: 'No.' }, 401);
    if (!publisher) return c.json({ error: NO_INSTAGRAM }, 503);
    const result = await publishDue({ posts, publisher, files });
    if (result.published.length) cached = null;
    return c.json(result);
  });

  // Comments and cafe suggestions of the readers (JSON).
  app.route('/api', createApi({ store, salt }));

  // The reader pages. The old site's stop URLs (/coffee/<slug>/) stay the same. A page of an
  // id that the tour does not have answers 404 (the app shows its not-found page).
  app.get('/coffee/:slug{.+[^/]$}', (c) =>
    c.redirect(`${new URL(c.req.url).pathname}/`, 301),
  );
  app.get('*', async (c) => {
    let pathname: string;
    try {
      pathname = decodeURI(new URL(c.req.url).pathname);
    } catch {
      // The address is not valid text ("/%E0%A4%A"): no page can have it, and Ember cannot read it.
      return c.redirect('/not-found', 302);
    }
    const stops = await tour();
    const all = buildTour(stops);
    const found = exists(all, pathname);
    const page = await veneer.render(
      c,
      { tour: stops },
      found ? {} : { status: 404 },
    );
    const stop = found && all.bySlug.get(pathname.split('/')[2] ?? '');
    if (!stop) return page;
    // Veneer has one head for all pages, so the preview of the stop replaces that of the site.
    const html = await page.text();
    return c.newResponse(
      html.replace(SHARE_META, () => stopMeta(stop)),
      page,
    );
  });

  return app;
}
