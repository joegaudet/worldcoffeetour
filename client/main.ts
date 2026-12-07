// The browser entry: boots the Ember app on the DOM that the server rendered (Veneer
// rehydration). After the boot the Ember router moves between the pages; the globe stays.
import { readState, visitWithRehydration } from '@veneer-ts/ember';
import App from 'worldcoffeetour/app';

const app = App.create({ autoboot: false });
await visitWithRehydration(
  app,
  readState(document)?.url ?? `${location.pathname}${location.search}`,
);
