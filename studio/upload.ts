// The browser side of a photo upload: the file goes straight to Vercel Blob with a client token
// from the studio API (server/blob-files.ts). It is in the studio chunk, not in the reader.
import { upload } from '@vercel/blob/client';

export interface UploadedPhoto {
  url: string;
  width: number | null;
  height: number | null;
}

/** A file name that the token route takes: lower case, letters, digits, dots and dashes. */
export const safeName = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, '-')
    .replace(/^[^a-z0-9]+/, '')
    .replace(/\.{2,}/g, '.') || 'photo';

/** The size of the photo as the browser shows it, or null when it cannot read it. */
async function sizeOf(file: File) {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return { width: null, height: null };
  }
}

/** Uploads a photo of a post to Blob. The studio API records it after. */
export async function uploadPhoto(
  postId: string,
  file: File,
): Promise<UploadedPhoto> {
  const [size, blob] = await Promise.all([
    sizeOf(file),
    upload(`posts/${postId}/${safeName(file.name)}`, file, {
      access: 'public',
      contentType: file.type,
      handleUploadUrl: `/studio/api/posts/${encodeURIComponent(postId)}/photos/token`,
    }),
  ]);
  return { url: blob.url, ...size };
}
