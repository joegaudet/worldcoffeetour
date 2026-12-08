// The browser build of the islands (client/main.ts) and of the studio passkey buttons
// (client/passkey.ts) into the static folder of the Vercel output. The entries have fixed names,
// because the server puts their URLs in its pages.
import { mergeConfig } from 'vite';
import base from './vite.config.mjs';

export default mergeConfig(base, {
  build: {
    outDir: '.vercel/output/static',
    emptyOutDir: false,
    rollupOptions: {
      input: { client: 'client/main.ts', passkey: 'client/passkey.ts' },
      output: {
        entryFileNames: 'islands/[name].js',
        chunkFileNames: 'islands/[name]-[hash].js',
        assetFileNames: 'islands/[name]-[hash][extname]',
      },
    },
  },
});
