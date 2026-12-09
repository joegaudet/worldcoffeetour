import { describe, expect, it, vi } from 'vitest';
import { runCron } from './cron.mjs';

const env = {
  CRON_TARGET_URL: 'http://web.railway.internal:8080',
  CRON_SECRET: 'secret-for-tests',
};

describe('the cron service', () => {
  it('calls the cron route of the web service with the cron secret', async () => {
    const http = vi.fn(() => Promise.resolve(Response.json({ published: 1 })));
    const run = await runCron('/api/cron/publish', env, http);
    expect(http).toHaveBeenCalledWith(
      new URL('http://web.railway.internal:8080/api/cron/publish'),
      expect.objectContaining({
        headers: { authorization: 'Bearer secret-for-tests' },
      }),
    );
    expect(run).toEqual({
      ok: true,
      line: '/api/cron/publish: 200 {"published":1}',
    });
  });

  it('fails when the route fails', async () => {
    const http = vi.fn(() =>
      Promise.resolve(Response.json({ error: 'No.' }, { status: 401 })),
    );
    expect((await runCron('/api/cron/publish', env, http)).ok).toBe(false);
  });

  it('calls only a cron route, and only with the target and the secret', async () => {
    const http = vi.fn();
    await expect(runCron('/studio/api/users', env, http)).rejects.toThrow(
      'Usage',
    );
    await expect(
      runCron('/api/cron/publish', { ...env, CRON_SECRET: '' }, http),
    ).rejects.toThrow('Usage');
    expect(http).not.toHaveBeenCalled();
  });
});
