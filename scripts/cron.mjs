// One run of a cron route of the site, for a Railway cron service. The service starts on its
// schedule, calls the web service over the private network, and stops.
//   CRON_TARGET_URL=http://web.railway.internal:8080 CRON_SECRET=... node cron.mjs /api/cron/publish
import { pathToFileURL } from 'node:url';

/** The HTTP client is an argument, as in server/blob-files.ts: the tests give a stub. */
export async function runCron(path, env, http = globalThis.fetch) {
  const { CRON_TARGET_URL, CRON_SECRET } = env;
  if (!path?.startsWith('/api/cron/') || !CRON_TARGET_URL || !CRON_SECRET)
    throw new Error(
      'Usage: CRON_TARGET_URL=... CRON_SECRET=... node cron.mjs /api/cron/<job>',
    );
  const res = await http(new URL(path, CRON_TARGET_URL), {
    headers: { authorization: `Bearer ${CRON_SECRET}` },
    // The Vercel function had 300 seconds: the same limit for one run.
    signal: AbortSignal.timeout(300_000),
  });
  // The answer of a cron route is a count or an error, with no secret.
  const body = (await res.text()).slice(0, 500);
  return { ok: res.ok, line: `${path}: ${res.status} ${body}` };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { ok, line } = await runCron(process.argv[2], process.env);
  console.log(line);
  if (!ok) process.exitCode = 1;
}
