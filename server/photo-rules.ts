// The photos that the studio takes. Blob checks them at the upload (server/blob-files.ts), and the
// studio checks them first, to say why it refuses a file (studio/photos-panel.gts).

/** The types that a browser can read for the width and height. */
export const PHOTO_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
];
export const PHOTO_MAX_BYTES = 20 * 1024 * 1024;
