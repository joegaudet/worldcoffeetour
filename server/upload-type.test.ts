// The browser upload sends the plain media type: the Blob token allows `audio/webm`, not
// `audio/webm;codecs=opus`, which is what MediaRecorder gives.
import { describe, expect, it } from 'vitest';
import { uploadOptions } from '../studio/upload-options';

describe('uploadOptions', () => {
  it('sends a recorded take with its plain media type', () => {
    const take = new Blob(['x'], { type: 'audio/webm;codecs=opus' });
    expect(uploadOptions('p', take, 'voice').contentType).toBe('audio/webm');
  });

  it('sends a clip with its plain media type', () => {
    const clip = new Blob(['x'], { type: 'video/mp4;codecs=avc1,mp4a' });
    expect(uploadOptions('p', clip, 'video').contentType).toBe('video/mp4');
  });

  it('keeps the kind and the token route of the post', () => {
    const photo = new Blob(['x'], { type: 'image/jpeg' });
    expect(uploadOptions('a b', photo, 'photo')).toMatchObject({
      access: 'public',
      contentType: 'image/jpeg',
      clientPayload: '{"kind":"photo"}',
      handleUploadUrl: '/studio/api/posts/a%20b/photos/token',
    });
  });
});
