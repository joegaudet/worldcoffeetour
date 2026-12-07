// The entry of the prototypes: boots the shell with the variation of the page.
import { boot } from './shell.js';

const variants = {
  v1: () => import('./v1-chapters.js'),
  v2: () => import('./v2-journal.js'),
  v3: () => import('./v3-globe.js'),
};
const { default: variant } = await variants[document.body.dataset.variant]();
await boot(variant);
