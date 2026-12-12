import { defineConfig } from '@playwright/test';

const PORT = 8798;

/**
 * The studio in a real browser, at the sizes of the iPhone Duo and of a phone. The tests use the
 * build in `.vercel/output` (run `pnpm build` first: `pnpm test:e2e` does), and the test server
 * of `e2e/server.ts`, which has its stores in memory.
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
    command: 'tsx e2e/server.ts',
    env: { E2E_PORT: String(PORT) },
    url: `http://localhost:${PORT}/studio/login`,
    reuseExistingServer: !process.env['CI'],
  },
  projects: [
    // Safari is the browser of the iPhone.
    {
      name: 'webkit',
      use: { browserName: 'webkit' },
      testIgnore: '**/capture*.spec.ts',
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
