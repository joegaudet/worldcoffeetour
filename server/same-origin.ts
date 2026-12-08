// The same-origin check of the studio. The browser sends the session cookie on a form post from
// any site, so a change with the cookie is accepted only when the Origin header is this site.
import type { Context } from 'hono';

/** The origin of this site, as the browser sees it. */
export function siteOrigin(c: Context): string {
  const url = new URL(c.req.url);
  // Vercel ends TLS before the function, so the request URL is http. The proxy sends the real scheme.
  const proto = c.req.header('x-forwarded-proto')?.split(',')[0]?.trim();
  return proto ? `${proto}://${url.host}` : url.origin;
}

/** True when the request comes from a page of this site. */
export function sameOrigin(c: Context): boolean {
  return c.req.header('origin') === siteOrigin(c);
}
