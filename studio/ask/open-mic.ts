// The open mic of the Rate and tell step: one VoiceSession from Talk through Ask. Each pause ends
// a clip, and the words of the clip go to the page. A tap on the mic closes it.
import {
  browserMicrophone,
  clipSpeechToText,
  VoiceSession,
  type SpeechToText,
  type Transcriber,
} from '@foreman-ts/voice';

/** How long a pause ends a clip, and how quiet it is (0 to 1). */
const END_ON_SILENCE = { ms: 1200, level: 0.04 };

/**
 * The microphone of the browser, with a clip for each pause.
 * shortcut: Foreman 0.1.0 has no `endOnSilence`; the option goes in as data and 0.1.0 does not
 * read it, so a clip ends only when Joe taps the mic. Upgrade to Foreman 0.2, which adds
 * `clipSpeechToText({ endOnSilence })`, then check `openMic` below against how 0.2 gives the
 * transcript of each clip.
 */
export function openMicSpeech(transcriber: Transcriber): SpeechToText {
  const options = {
    microphone: browserMicrophone(),
    transcriber,
    endOnSilence: END_ON_SILENCE,
  };
  return clipSpeechToText(options);
}

/**
 * A voice session that stays open. A final transcript while it listens is a clip that a pause
 * ended. The tap that closes the mic gives the last clip to `onTranscript`; then the session
 * does not listen again.
 */
export function openMic(
  stt: SpeechToText,
  onClip: (text: string) => void | Promise<void>,
): VoiceSession {
  const clip = async (text: string) => {
    if (text.trim()) await onClip(text.trim());
  };
  const voice: VoiceSession = new VoiceSession({
    stt,
    onPartial: (transcript) => {
      // A tap moves the machine to `thinking` first, so its clip goes to `onTranscript` only.
      // Foreman 0.2 marks the clip of a pause `utterance` and gives it to `onTranscript` too.
      const { text, final } = transcript;
      if ('utterance' in transcript && transcript.utterance) return;
      if (final && voice.state === 'listening') void clip(text);
    },
    onTranscript: (text) => clip(text),
  });
  return voice;
}
