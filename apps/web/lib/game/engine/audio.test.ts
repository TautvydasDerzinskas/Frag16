import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { bootEngine, type BootOptions } from "./boot";

const load = createRequire(import.meta.url);
const wasm = load.resolve("xash3d-fwgs/xash.wasm");

// Use the shipped engine and its JavaScript audio driver, skipping the wrapper's game libraries and main loop.
vi.mock("xash3d-fwgs", () => ({
  Xash3D: class {
    constructor(readonly options: { module: object }) {}
    async init() {
      const { default: start } = load(join(dirname(wasm), "generated/xash.js")) as {
        default: (options: object) => Promise<unknown>;
      };
      await start(this.options.module);
    }
  },
}));

type AudioExports = {
  __wasm_apply_data_relocs(): void;
  calloc(count: number, size: number): number;
  free(ptr: number): void;
  SDL_AudioInit(driver: number): number;
  SDL_GetNumAudioDevices(capture: number): number;
  SDL_OpenAudioDevice(name: number, capture: number, desired: number, obtained: number, changes: number): number;
  SDL_AudioQuit(): void;
};

afterEach(() => vi.unstubAllGlobals());

it("offers the game audio playback and no capture device even when the browser has a microphone", async () => {
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("document", {});
  class AudioContext {
    sampleRate = 48000;
    state = "running";
    createScriptProcessor() {
      return { connect() {}, disconnect() {} };
    }
    close() {}
  }
  const getUserMedia = vi.fn();
  vi.stubGlobal("AudioContext", AudioContext);
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia }, userActivation: { hasBeenActive: true } });
  const empty = new Uint8Array();
  const { runtime } = await bootEngine({
    canvas: { getContext: () => null } as unknown as HTMLCanvasElement,
    modules: { xash: readFileSync(wasm), menu: empty, server: empty, filesystem: empty, render: empty, client: empty },
    net: {} as BootOptions["net"],
    onLine: () => {},
    onFatal: (message) => {
      throw new Error(message);
    },
  });
  const audio = runtime!.exports as unknown as AudioExports;
  // Normally the engine relocates its function pointers just before main().
  audio.__wasm_apply_data_relocs();
  expect(audio.SDL_AudioInit(0)).toBe(0);
  const spec = audio.calloc(1, 32); // A zeroed SDL_AudioSpec asks for the default format.
  try {
    expect(audio.SDL_GetNumAudioDevices(0)).toBe(1);
    expect(audio.SDL_GetNumAudioDevices(1)).toBe(0);
    expect(audio.SDL_OpenAudioDevice(0, 0, spec, 0, 0)).toBeGreaterThan(0);
    expect(audio.SDL_OpenAudioDevice(0, 1, spec, 0, 0)).toBe(0);
    expect(getUserMedia).not.toHaveBeenCalled();
  } finally {
    audio.SDL_AudioQuit();
    audio.free(spec);
  }
});
