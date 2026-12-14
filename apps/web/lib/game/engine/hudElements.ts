// Switches off parts of the game's own HUD that ours replaces. The client's HUD calls each element's Draw through the
// function table, so a Draw that draws nothing in its slot stops that element and leaves the rest of the HUD alone.
import { type EngineRuntime, symbol } from "./runtime";

/** The client's (cs16-client's) Draw of each HUD element we may switch off. */
export const HUD_DRAWS = {
  /** CHudSpectatorGui: black bars, the scores, the map and the watched player's name. */
  spectator: "_ZN16CHudSpectatorGui4DrawEf",
  /** CHudHealth: health, with the damage and pain indicators. */
  health: "_ZN10CHudHealth4DrawEf",
  /** CHudBattery: armour. */
  armour: "_ZN11CHudBattery4DrawEf",
  /** CHudScenario: a scenario icon beside the round timer. */
  scenario: "_ZN12CHudScenario4DrawEf",
  /** CHudRadar: the radar in the top left corner, with the player's place name under it. */
  radar: "_ZN9CHudRadar4DrawEf",
  /** CHudTimer: the round clock at the bottom. */
  timer: "_ZN9CHudTimer4DrawEf",
  /** CHudMoney: the money at the bottom right. */
  money: "_ZN9CHudMoney4DrawEf",
} as const;

export type HudElement = keyof typeof HUD_DRAWS;

// (module (func (param i32 f32) (result i32) i32.const 1) (export "f" (func 0))): a HUD element's Draw(float flTime)
// that draws nothing and reports success, as the element's own does when it has nothing to show.
const DRAW_NOTHING = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x01, 0x07, 0x01, 0x60, 0x02, 0x7f, 0x7d, 0x01, 0x7f, 0x03, 0x02,
  0x01, 0x00, 0x07, 0x05, 0x01, 0x01, 0x66, 0x00, 0x00, 0x0a, 0x06, 0x01, 0x04, 0x00, 0x41, 0x01, 0x0b,
]);

/**
 * Stops the client drawing `elements`. All or nothing: false, with every element left as it was, when the client
 * lacks any of them, so the caller can hide them some other way.
 */
export function hideHudElements(rt: EngineRuntime, elements: readonly HudElement[]): boolean {
  const slots = elements.map((element) => symbol(rt, HUD_DRAWS[element]));
  if (slots.some((slot) => !slot || !rt.table.get(slot))) return false;
  const nothing = new WebAssembly.Instance(new WebAssembly.Module(DRAW_NOTHING)).exports.f as WebAssembly.ExportValue;
  for (const slot of slots) rt.table.set(slot, nothing);
  return true;
}
