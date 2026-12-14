// Servers the player pinned to the top of the list, by address (host:port), kept in this computer's localStorage
// beside the profiles. A pinned server stays in the list while frag16.com doesn't list it: the client asks the server
// itself, so it can still be joined.
export const PINS_KEY = "frag16.client.pinned";
/** The most servers pinned at once. */
export const MAX_PINS = 50;

type Store = Pick<Storage, "getItem" | "setItem">;

const ADDRESS = /^[a-z0-9.-]{1,253}:\d{1,5}$/i;

/** The pinned addresses, in the order they were pinned. */
export function readPins(storage: Store | null): string[] {
  try {
    const kept = JSON.parse(storage?.getItem(PINS_KEY) ?? "[]") as unknown;
    if (!Array.isArray(kept)) return [];
    const pins = kept.filter((a): a is string => typeof a === "string" && ADDRESS.test(a));
    return [...new Set(pins)].slice(0, MAX_PINS);
  } catch {
    return [];
  }
}

/** Pins `address`, or unpins it when it's pinned, and returns the pins as kept. Past MAX_PINS, nothing more pins. */
export function togglePin(storage: Store | null, address: string): string[] {
  const pins = readPins(storage);
  const next = pins.includes(address)
    ? pins.filter((a) => a !== address)
    : ADDRESS.test(address) && pins.length < MAX_PINS
      ? [...pins, address]
      : pins;
  try {
    storage?.setItem(PINS_KEY, JSON.stringify(next));
  } catch {
    // A full storage: the pin lasts until the window closes.
  }
  return next;
}
