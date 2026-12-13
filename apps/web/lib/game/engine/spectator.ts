// The game's spectator camera, from the client module: the view a dead player or a spectator watches through
// (g_iUser1, the server's observer mode) and whom (g_iUser2, a player index).
import { type EngineRuntime, heap, symbol } from "./runtime";

/** The server's observer modes (OBS_* in ReGameDLL), as g_iUser1 holds them: 0 while playing. */
export const SPEC = { none: 0, chaseLocked: 1, chaseFree: 2, roaming: 3, inEye: 4, mapFree: 5, mapChase: 6 } as const;

export type SpectatorView = {
  /** One of SPEC. */
  mode: number;
  /** The player watched; 0 for none (the free camera has none). */
  target: number;
};

/** Reads the camera from the client's two globals. Pure, so it is tested on a made-up memory. */
export function readSpectatorView(bytes: Uint8Array, modeAt: number, targetAt: number): SpectatorView {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { mode: view.getInt32(modeAt, true), target: view.getInt32(targetAt, true) };
}

export type SpectatorSource = { read(): SpectatorView };

export function spectatorSource(rt: EngineRuntime): SpectatorSource | undefined {
  const modeAt = symbol(rt, "g_iUser1");
  const targetAt = symbol(rt, "g_iUser2");
  if (!modeAt || !targetAt) return undefined;
  return { read: () => readSpectatorView(heap(rt), modeAt, targetAt) };
}
