import { describe, expect, it } from "vitest";
import { MAX_PINS, PINS_KEY, readPins, togglePin } from "./pins";

function memory(): Pick<Storage, "getItem" | "setItem"> {
  const items = new Map<string, string>();
  return { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => void items.set(k, v) };
}

describe("pinned servers", () => {
  it("pin and unpin by address, kept in the order pinned", () => {
    const storage = memory();
    expect(readPins(storage)).toEqual([]);
    expect(togglePin(storage, "203.0.113.5:27015")).toEqual(["203.0.113.5:27015"]);
    expect(togglePin(storage, "play.example.com:27016")).toEqual(["203.0.113.5:27015", "play.example.com:27016"]);
    expect(togglePin(storage, "203.0.113.5:27015")).toEqual(["play.example.com:27016"]);
    expect(readPins(storage)).toEqual(["play.example.com:27016"]);
  });

  it("keep only addresses, and no more than the most", () => {
    const storage = memory();
    storage.setItem(PINS_KEY, JSON.stringify(["203.0.113.5:27015", 4, "x; quit", "203.0.113.5:27015", "a:1"]));
    expect(readPins(storage)).toEqual(["203.0.113.5:27015", "a:1"]);
    for (const text of ["{", "{}", "null"]) {
      storage.setItem(PINS_KEY, text);
      expect(readPins(storage)).toEqual([]);
    }
    storage.setItem(PINS_KEY, JSON.stringify(Array.from({ length: MAX_PINS }, (_, i) => `198.51.100.${i}:27015`)));
    expect(togglePin(storage, "203.0.113.5:27015")).toHaveLength(MAX_PINS);
    expect(togglePin(storage, "not an address")).not.toContain("not an address");
    expect(readPins(null)).toEqual([]);
    expect(togglePin(null, "203.0.113.5:27015")).toEqual(["203.0.113.5:27015"]);
  });
});
