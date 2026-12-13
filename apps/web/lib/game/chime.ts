// A short rising chime for getting into the match after a wait for a slot, made with Web Audio, so there's no sound
// file to ship.

export type Chime = { play: () => void };

type AudioContextClass = new () => AudioContext;

/** Two notes, a fifth apart: E5 then B5. */
const NOTES = [659.25, 987.77] as const;
const GAP = 0.14;
const LENGTH = 0.4;
const VOLUME = 0.18;

/**
 * Opens the page's audio for a chime to play later. Call it from a click: browsers start audio only after the player
 * has interacted with the page. Undefined where there's no Web Audio, or it refuses to start.
 */
export function prepareChime(
  Context: AudioContextClass | undefined = globalThis.AudioContext as AudioContextClass | undefined,
): Chime | undefined {
  if (!Context) return undefined;
  let audio: AudioContext;
  try {
    audio = new Context();
  } catch {
    return undefined;
  }
  void audio.resume().catch(() => {});
  return {
    play: () => {
      const start = audio.currentTime;
      NOTES.forEach((frequency, i) => note(audio, frequency, start + i * GAP));
    },
  };
}

/** One soft sine note at `at`, rising in fast and fading out. */
function note(audio: AudioContext, frequency: number, at: number): void {
  const tone = audio.createOscillator();
  const volume = audio.createGain();
  tone.type = "sine";
  tone.frequency.value = frequency;
  volume.gain.setValueAtTime(0.0001, at);
  volume.gain.exponentialRampToValueAtTime(VOLUME, at + 0.02);
  volume.gain.exponentialRampToValueAtTime(0.0001, at + LENGTH - 0.05);
  tone.connect(volume).connect(audio.destination);
  tone.start(at);
  tone.stop(at + LENGTH);
}
