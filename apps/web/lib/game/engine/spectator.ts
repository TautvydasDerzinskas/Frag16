// The game's spectator camera, from the client module: the view a dead player or a spectator watches through
// (g_iUser1, the server's observer mode) and whom (g_iUser2, a player index). And switching off the client's own
// spectator screen (CHudSpectatorGui: black bars, the scores, the map and the watched player's name), whose place
// our HUD's label takes.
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

// (module (func (param i32 f32) (result i32) i32.const 1) (export "f" (func 0))): a HUD element's Draw(float flTime)
// that draws nothing and reports success, as the element's own does when it has nothing to show.
const DRAW_NOTHING = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x01, 0x07, 0x01, 0x60, 0x02, 0x7f, 0x7d, 0x01, 0x7f, 0x03, 0x02,
  0x01, 0x00, 0x07, 0x05, 0x01, 0x01, 0x66, 0x00, 0x00, 0x0a, 0x06, 0x01, 0x04, 0x00, 0x41, 0x01, 0x0b,
]);

/**
 * Stops the client drawing its spectator screen, by putting a Draw that draws nothing in its Draw's slot of the
 * function table (the HUD calls it through that slot). False when the client has no such screen.
 */
export function hideSpectatorScreen(rt: EngineRuntime): boolean {
  const draw = symbol(rt, "_ZN16CHudSpectatorGui4DrawEf");
  if (!draw || !rt.table.get(draw)) return false;
  rt.table.set(
    draw,
    new WebAssembly.Instance(new WebAssembly.Module(DRAW_NOTHING)).exports.f as WebAssembly.ExportValue,
  );
  return true;
}
