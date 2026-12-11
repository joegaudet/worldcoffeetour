// The pure parts of an upload (studio/upload.ts), apart so that the server tests can import them
// without the WarpDrive store.
import { baseType, type UploadKind } from '../server/photo-rules';

/** A file name that the token route takes: lower case, letters, digits, dots and dashes. */
export const safeName = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, '-')
    .replace(/^[^a-z0-9]+/, '')
    .replace(/\.{2,}/g, '.') || 'photo';

/**
 * The options of an upload. The content type is the plain media type: the Blob token allows
 * `audio/webm`, and MediaRecorder gives `audio/webm;codecs=opus`, which Blob refuses.
 */
export const uploadOptions = (
  postId: string,
  file: Blob,
  kind: UploadKind,
) => ({
  access: 'public' as const,
  contentType: baseType(file.type),
  clientPayload: JSON.stringify({ kind }),
  handleUploadUrl: `/studio/api/posts/${encodeURIComponent(postId)}/photos/token`,
});
