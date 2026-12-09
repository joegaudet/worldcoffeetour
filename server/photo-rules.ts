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

/** Clips: MP4 and MOV go to Instagram too; WebM (Chrome) stays on the site only. */
export const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];
export const VIDEO_MAX_BYTES = 300 * 1024 * 1024;

/** Voice takes: iOS Safari records audio/mp4, Chrome audio/webm. */
export const AUDIO_TYPES = [
  'audio/mp4',
  'audio/webm',
  'audio/mpeg',
  'audio/ogg',
];
export const AUDIO_MAX_BYTES = 50 * 1024 * 1024;

export type UploadKind = 'photo' | 'video' | 'voice';

/** What Blob takes for each kind of upload. */
export const UPLOAD_RULES: Record<
  UploadKind,
  { types: string[]; max: number }
> = {
  photo: { types: PHOTO_TYPES, max: PHOTO_MAX_BYTES },
  video: { types: VIDEO_TYPES, max: VIDEO_MAX_BYTES },
  voice: { types: AUDIO_TYPES, max: AUDIO_MAX_BYTES },
};

/** The media type without its parameters: `audio/webm;codecs=opus` → `audio/webm`. */
export const baseType = (type: string) =>
  type.split(';')[0]!.trim().toLowerCase();

/**
 * A key in the photo bucket that the /photos route serves (server/app.ts): posts/<id>/<name>
 * (the studio) or photos/<slug>/<name> (the first import). Letters with accents are allowed.
 * scripts/copy-blob-to-bucket.mjs refuses to copy a key that does not match.
 */
export const PHOTO_KEY =
  /^(posts|photos)\/[\p{L}\p{N}_-]+\/[\p{L}\p{N}_-]+(\.[\p{L}\p{N}_-]+)*$/u;
