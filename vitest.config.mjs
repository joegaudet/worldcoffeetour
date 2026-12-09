import { defineConfig } from 'vitest/config';

// Server and script tests run in Node, without the Ember build plugins of vite.config.mjs.
export default defineConfig({
  test: {
    include: ['server/**/*.test.ts', 'scripts/**/*.test.ts'],
    // Each password hash and sign-in runs scrypt at the production cost (server/users-store.ts),
    // which is slow when all the test files run at once.
    testTimeout: 30_000,
  },
});
