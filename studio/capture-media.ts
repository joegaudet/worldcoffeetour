// The media work of a capture in the browser: JPEG photos (Instagram takes only JPEG), a still
// for each clip, and the length of a voice take.

/** The photo as a JPEG. A type that the browser cannot read (HEIC on Chrome) stays as it is. */
export async function jpegOf(photo: Blob): Promise<Blob> {
  if (photo.type === 'image/jpeg') return photo;
  try {
    const bitmap = await createImageBitmap(photo);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
    bitmap.close();
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('no JPEG'))),
        'image/jpeg',
        0.9,
      ),
    );
  } catch {
    return photo;
  }
}

/** Runs `use` on a media element of the file, and gives up after `ms`. */
function withMedia<T>(
  file: Blob,
  tag: 'video' | 'audio',
  use: (el: HTMLVideoElement, done: (v: T) => void) => void,
  fallback: T,
  ms = 5000,
): Promise<T> {
  return new Promise((resolve) => {
    const el = document.createElement(tag) as HTMLVideoElement;
    const url = URL.createObjectURL(file);
    let over = false;
    const done = (v: T) => {
      if (over) return;
      over = true;
      URL.revokeObjectURL(url);
      el.removeAttribute('src');
      resolve(v);
    };
    setTimeout(() => done(fallback), ms);
    el.addEventListener('error', () => done(fallback));
    el.muted = true;
    el.preload = 'metadata';
    if (tag === 'video') el.playsInline = true;
    use(el, done);
    el.src = url;
  });
}

/** A JPEG still of the clip, or null when the browser cannot read it. */
export const posterOf = (clip: Blob) =>
  withMedia<Blob | null>(
    clip,
    'video',
    (video, done) => {
      video.addEventListener('loadeddata', () => (video.currentTime = 0.1), {
        once: true,
      });
      video.addEventListener(
        'seeked',
        () => {
          const canvas = document.createElement('canvas');
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          canvas.getContext('2d')!.drawImage(video, 0, 0);
          canvas.toBlob((b) => done(b), 'image/jpeg', 0.85);
        },
        { once: true },
      );
    },
    null,
  );

/** The length of a take in whole seconds, or null (a WebM take often has no length). */
export const durationOf = (take: Blob) =>
  withMedia<number | null>(
    take,
    'audio',
    (audio, done) =>
      audio.addEventListener('loadedmetadata', () =>
        done(
          Number.isFinite(audio.duration) && audio.duration > 0
            ? Math.max(1, Math.round(audio.duration))
            : null,
        ),
      ),
    null,
    3000,
  );

/** The file extension of a media type. */
export const extensionOf = (type: string) =>
  ({
    'image/jpeg': 'jpg',
    'video/mp4': 'mp4',
    'video/quicktime': 'mov',
    'video/webm': 'webm',
    'audio/mp4': 'm4a',
    'audio/webm': 'webm',
    'audio/mpeg': 'mp3',
    'audio/ogg': 'ogg',
  })[type.split(';')[0]!] ?? 'bin';
