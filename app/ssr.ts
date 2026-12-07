// The entry of the Vite SSR build. The Hono server calls `render` for each page request.
import { createEmberRenderer } from '@veneer-ts/ssr/ember';
import App from './app';

export const render = createEmberRenderer({
  app: () => App.create({ autoboot: false }),
});
