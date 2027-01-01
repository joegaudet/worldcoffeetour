import { defineConfig } from '@playwright/test';

const PORT = 8798;

/** Sessions, not the bearer token: the reader pages, and the sign-in of the studio. */
const NO_TOKEN = { extraHTTPHeaders: {} };
const DESKTOP = {
  browserName: 'chromium',
  viewport: { width: 1440, height: 900 },
} as const;

/**
 * The reader pages and the studio in a real browser, on a desktop, an iPhone and the iPhone Duo.
 * The tests use the build in `.vercel/output` and the test server of `e2e/server.ts`, which has
 * its stores in memory. `pnpm test:e2e` builds both first.
 */
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    colorScheme: 'dark',
    extraHTTPHeaders: { authorization: 'Bearer e2e-token' },
  },
  webServer: {
    command: 'node .vercel/e2e/server.mjs',
    env: { E2E_PORT: String(PORT) },
    url: `http://localhost:${PORT}/studio/login`,
    // Always a new server: its stores are in memory, and the server of a different checkout can
    // be on the same port.
    reuseExistingServer: false,
  },
  projects: [
    // Safari is the browser of the iPhone.
    {
      name: 'webkit',
      use: { browserName: 'webkit' },
      testMatch: '**/duo.spec.ts',
    },
    {
      name: 'site',
      testMatch: '**/site.spec.ts',
      use: { ...DESKTOP, ...NO_TOKEN },
    },
    {
      name: 'site-phone',
      testMatch: '**/site-phone.spec.ts',
      use: { browserName: 'webkit', ...NO_TOKEN },
    },
    {
      name: 'studio-desktop',
      testMatch: '**/studio-desktop.spec.ts',
      use: { ...DESKTOP, ...NO_TOKEN },
    },
    // The capture needs a microphone: Chromium has one for tests.
    {
      name: 'chromium-capture',
      testMatch: '**/capture*.spec.ts',
      use: {
        browserName: 'chromium',
        launchOptions: {
          args: [
            '--use-fake-device-for-media-stream',
            '--use-fake-ui-for-media-stream',
          ],
        },
        permissions: ['camera', 'microphone'],
      },
    },
  ],
});
