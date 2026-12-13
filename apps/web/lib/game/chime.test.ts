import { describe, expect, it } from "vitest";
import { prepareChime } from "./chime";

type Played = { frequency: number; start: number; stop: number; peak: number };

/** Just enough of Web Audio to hear what the chime would play. */
function fakeAudio() {
  const played: Played[] = [];
  let resumed = 0;
  class FakeContext {
    currentTime = 12;
    destination = {};
    resume() {
      resumed++;
      return Promise.resolve();
    }
    createGain() {
      const ramps: number[] = [];
      return {
        gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: (value: number) => ramps.push(value) },
        connect: (to: unknown) => to,
        ramps,
      };
    }
    createOscillator() {
      const tone = {
        type: "",
        frequency: { value: 0 },
        gain: undefined as { ramps: number[] } | undefined,
        connect(volume: { ramps: number[] }) {
          tone.gain = volume;
          return volume;
        },
        start(at: number) {
          played.push({ frequency: tone.frequency.value, start: at, stop: 0, peak: 0 });
        },
        stop(at: number) {
          const last = played.at(-1)!;
          last.stop = at;
          last.peak = Math.max(...(tone.gain?.ramps ?? [0]));
        },
      };
      return tone;
    }
  }
  return { Context: FakeContext as unknown as new () => AudioContext, played, resumed: () => resumed };
}

describe("the chime for getting in", () => {
  it("opens the audio when prepared, during the click", () => {
    const audio = fakeAudio();
    prepareChime(audio.Context);
    expect(audio.resumed()).toBe(1);
    expect(audio.played).toEqual([]);
  });

  it("plays two short, soft notes, rising", () => {
    const audio = fakeAudio();
    prepareChime(audio.Context)!.play();
    expect(audio.played.map((n) => Math.round(n.frequency))).toEqual([659, 988]);
    expect(audio.played.map((n) => n.start)).toEqual([12, 12.14]);
    for (const n of audio.played) {
      expect(n.stop - n.start).toBeLessThanOrEqual(0.5);
      expect(n.peak).toBeLessThanOrEqual(0.2);
    }
  });

  it("stays quiet where there's no Web Audio, or it won't start", () => {
    expect(prepareChime(undefined)).toBeUndefined();
    // A constructor that throws, as one does without an audio device.
    function Broken(): never {
      throw new Error("no audio device");
    }
    expect(prepareChime(Broken as unknown as new () => AudioContext)).toBeUndefined();
  });
});
