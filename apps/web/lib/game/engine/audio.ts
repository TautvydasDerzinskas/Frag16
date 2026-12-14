// In xash3d-fwgs 1.2.1 this entry in Emscripten's ASM_CONSTS checks for getUserMedia. The address can change
// with an engine upgrade, so audio.test.ts checks the devices reported by the packaged WebAssembly itself.
const SDL_HAS_CAPTURE = 790406;

/**
 * Xash opens the mic as it sets up voice chat, even before push-to-talk. That puts Bluetooth headsets in call
 * mode for every app. Tell SDL there's no capture support, leaving playback (including incoming voice) alone.
 */
export function disableMicrophone(imports: WebAssembly.Imports): void {
  const env = imports.env;
  const run = env?.emscripten_asm_const_int_sync_on_main_thread;
  if (!env || typeof run !== "function") throw new Error("Cannot disable microphone capture in this engine build.");

  // Keep the original Emscripten function signature for the engine's dynamic libraries.
  env.emscripten_asm_const_int_sync_on_main_thread = Object.assign(
    (code: number, signature: number, args: number) => (code === SDL_HAS_CAPTURE ? 0 : run(code, signature, args)),
    run,
  );
}
