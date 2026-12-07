import { createEmberRenderer } from '@veneer-ts/ssr/ember';
import App from './app';

// `rehydrate: true` puts Glimmer's markers in the HTML, so the browser app (client/main.ts)
// keeps the server DOM and goes on from it.
export const render = createEmberRenderer({
  app: () => App.create({ autoboot: false }),
  rehydrate: true,
});
