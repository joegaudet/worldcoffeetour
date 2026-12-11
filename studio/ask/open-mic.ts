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

/** The microphone of the browser, with a clip for each pause. */
export function openMicSpeech(transcriber: Transcriber): SpeechToText {
  const options = {
    microphone: browserMicrophone(),
    transcriber,
    endOnSilence: END_ON_SILENCE,
  };
  return clipSpeechToText(options);
}

/**
 * A voice session that stays open. Foreman gives the clip of each pause, and the last clip of
 * the tap that closes the mic, to `onTranscript`. After the tap the session does not listen again.
 */
export function openMic(
  stt: SpeechToText,
  onClip: (text: string) => void | Promise<void>,
): VoiceSession {
  return new VoiceSession({
    stt,
    onTranscript: async (text) => {
      if (text.trim()) await onClip(text.trim());
    },
  });
}
