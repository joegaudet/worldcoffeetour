import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { extensions, classicEmberSupport, ember } from '@embroider/vite';
import { babel } from '@rollup/plugin-babel';

// The ES build of @simple-dom/* is not complete (void-map has only a default export), so the
// server bundle takes simple-dom from its CommonJS `main`, as Node and the Veneer demos do.
// pg-pool is the same: pg requires it, and its ES wrapper gives a module, not the Pool class.
const simpleDomFromMain = () => ({
  name: 'wct:simple-dom-main',
  enforce: 'pre',
  resolveId(source, importer) {
    if (!/^(simple-dom|@simple-dom\/[\w-]+|pg-pool)$/.test(source) || !importer)
      return null;
    return createRequire(importer).resolve(source);
  },
});

// shortcut: Veneer and Joinery (the camera, until its release) are linked from local checkouts,
// which have their own ember-source. Its Ember imports must use the app's copy, or the server bundle has two Embers
// and the Veneer service gets no owner. Remove this when Veneer comes from npm.
const appRoot = fileURLToPath(new URL('./app/app.ts', import.meta.url));
const oneEmber = () => ({
  name: 'wct:one-ember',
  enforce: 'pre',
  resolveId(source, importer) {
    if (
      !importer?.includes('/veneer/packages/') &&
      // The whole checkout: its own node_modules hold @switchyard-ts/ember, which imports
      // @glimmer/tracking too. A second copy there means the camera's state never re-renders.
      !importer?.includes('/wt-joinery-camera-field/')
    )
      return null;
    if (
      !/^(@ember\/|@glimmer\/|ember-source|@embroider\/|ember-modifier)/.test(
        source,
      )
    )
      return null;
    return this.resolve(source, appRoot, { skipSelf: true });
  },
});

export default defineConfig({
  plugins: [
    oneEmber(),
    simpleDomFromMain(),
    classicEmberSupport(),
    ember(),
    babel({
      babelHelpers: 'runtime',
      extensions,
    }),
  ],
  // One file for the Vercel function: every dependency goes into the server bundle.
  ssr: { noExternal: true, target: 'node' },
});
