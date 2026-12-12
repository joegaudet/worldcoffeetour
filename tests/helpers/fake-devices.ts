/**
 * A camera and a microphone for the tests: `getUserMedia` gives a painted canvas and a tone.
 * Gives the function that puts the real devices back.
 */
export function fakeDevices() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 48;
  const paint = canvas.getContext('2d')!;
  let frame = 0;
  const timer = setInterval(() => {
    paint.fillStyle = frame++ % 2 ? '#d4a574' : '#3a2c1f';
    paint.fillRect(0, 0, 64, 48);
  }, 30);
  const audio = new AudioContext();
  const tone = audio.createOscillator();
  const out = audio.createMediaStreamDestination();
  tone.connect(out);
  tone.start();
  const fake = {
    getUserMedia: ({ video }: MediaStreamConstraints) =>
      Promise.resolve(
        new MediaStream([
          ...(video ? canvas.captureStream(30).getVideoTracks() : []),
          ...out.stream.getAudioTracks().map((t) => t.clone()),
        ]),
      ),
    enumerateDevices: () => Promise.resolve([]),
  };
  Object.defineProperty(navigator, 'mediaDevices', {
    value: fake,
    configurable: true,
  });
  return async () => {
    clearInterval(timer);
    delete (navigator as { mediaDevices?: unknown }).mediaDevices;
    tone.stop();
    await audio.close();
  };
}
