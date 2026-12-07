// The browser build of the islands (client/main.ts) into the static folder of the Vercel output.
// The entry has a fixed name, because the server puts its URL in each page.
import { mergeConfig } from 'vite';
import base from './vite.config.mjs';

export default mergeConfig(base, {
  build: {
    outDir: '.vercel/output/static',
    emptyOutDir: false,
    rollupOptions: {
      input: 'client/main.ts',
      output: {
        entryFileNames: 'islands/client.js',
        chunkFileNames: 'islands/[name]-[hash].js',
        assetFileNames: 'islands/[name]-[hash][extname]',
      },
    },
  },
});
