// The salted hash of the client IP, for the rate limits. The server stores no raw IP.
import { createHash } from 'node:crypto';
import type { Context } from 'hono';

export function ipHash(c: Context, salt: string): string {
  const ip =
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
    c.req.header('x-real-ip')?.trim() ||
    'unknown';
  return createHash('sha256')
    .update(salt + ip)
    .digest('hex');
}
