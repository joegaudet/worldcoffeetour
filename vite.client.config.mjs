// The browser build of the islands (client/main.ts), of the studio passkey buttons
// (client/passkey.ts) and of the Benchdog RUM script (client/rum.ts) into the static folder of
// the Vercel output. The entries have fixed names,
// because the server puts their URLs in its pages.
import { mergeConfig } from 'vite';
import base from './vite.config.mjs';

export default mergeConfig(base, {
  build: {
    outDir: '.vercel/output/static',
    emptyOutDir: false,
    rollupOptions: {
      input: {
        client: 'client/main.ts',
        passkey: 'client/passkey.ts',
        rum: 'client/rum.ts',
      },
      output: {
        entryFileNames: 'islands/[name].js',
        chunkFileNames: 'islands/[name]-[hash].js',
        assetFileNames: 'islands/[name]-[hash][extname]',
        // The studio's Workbench components get their own chunk, and the Ember runtime gets one
        // too. A group takes no dependencies of its modules, so code that the reader pages share
        // (Joinery primitives, floating-ui) does not go into the studio chunk.
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            {
              name: 'studio',
              test: /node_modules\/.*@ember-(lattice|formwright)\//,
            },
            {
              name: 'ember',
              test: /node_modules\/.*(ember-source|@glimmer|@simple-dom|backburner\.js|router_js|route-recognizer|rsvp)\//,
            },
          ],
        },
      },
    },
  },
});
