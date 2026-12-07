import { defineConfig } from 'vitest/config';

// Server and script tests run in Node, without the Ember build plugins of vite.config.mjs.
export default defineConfig({
  test: { include: ['server/**/*.test.ts', 'scripts/**/*.test.ts'] },
});
