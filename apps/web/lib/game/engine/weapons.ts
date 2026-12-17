// cs16-client 0.1.2: CHud::UpdateClientData copies client_data_t::iWeaponBits to gHUD + 10000.
// CHudAmmo::Think uses that same word to update the weapon slots, including drops (which send no pickup message).
import { type EngineRuntime, symbol } from "./runtime";

export function weaponReader(rt: EngineRuntime): (() => number) | undefined {
  const hud = symbol(rt, "gHUD");
  const at = hud + 10_000;
  if (!hud || at + 4 > rt.memory.buffer.byteLength) return undefined;
  // The buffer can change as the engine loads a map.
  return () => new DataView(rt.memory.buffer).getUint32(at, true);
}
