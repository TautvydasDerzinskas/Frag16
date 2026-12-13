import { describe, expect, it } from "vitest";
import type { EngineRuntime } from "./runtime";
import { findTextEntry, hudTextReader, readTextEntry } from "./hudText";

const ENTRY = 44;
const NAME_FIELD = 36;

/** A made-up engine memory with cl_textmessage[] at `table`, its names at 64 + 16·i and texts at 2048 + 256·i. */
function memory(table: number, texts: string[]): Uint8Array {
  const bytes = new Uint8Array(8192);
  const view = new DataView(bytes.buffer);
  texts.forEach((text, i) => {
    const entry = table + i * ENTRY;
    const nameAt = 64 + i * 16;
    const textAt = 2048 + i * 256;
    bytes.set(new TextEncoder().encode(`TextMessage${i}`), nameAt);
    bytes.set(new TextEncoder().encode(text), textAt);
    view.setFloat32(entry + 12, 0.018, true);
    view.setFloat32(entry + 16, 0.9, true);
    view.setUint32(entry + NAME_FIELD, nameAt, true);
    view.setUint32(entry + NAME_FIELD + 4, textAt, true);
  });
  return bytes;
}

describe("a plugin's HUD text", () => {
  it("finds a channel's entry from the address of its name, and reads its text and place", () => {
    const bytes = memory(1024, ["", "Undead Level: 3   XP: 120/240"]);
    const entry = findTextEntry(bytes, 0, bytes.length, 64 + 16);
    expect(entry).toBe(1024 + ENTRY + NAME_FIELD);
    const read = readTextEntry(bytes, entry!, 1);
    expect(read).toMatchObject({ channel: 1, text: "Undead Level: 3   XP: 120/240" });
    expect(read.x).toBeCloseTo(0.018);
    expect(read.y).toBeCloseTo(0.9);
    expect(findTextEntry(bytes, 0, bytes.length, 7777)).toBeUndefined();
  });

  it("reads the text behind the name the client's handler gets, and nothing for a server's titles.txt name", () => {
    const bytes = memory(1024, ["", "Orc  XP: 10/150"]);
    const rt = {
      memory: { buffer: bytes.buffer },
      staticData: { from: 0, to: bytes.length },
    } as unknown as EngineRuntime;
    const read = hudTextReader(rt);
    // The handler gets the engine's own name string, so its view starts where the name lives.
    expect(read(new Uint8Array(bytes.buffer, 64 + 16, 13))?.text).toBe("Orc  XP: 10/150");
    // The text changes in place for the channel's next message.
    bytes.set(new TextEncoder().encode("Orc Level: 1   XP: 160/300\0"), 2048 + 256);
    expect(read(new Uint8Array(bytes.buffer, 64 + 16, 13))?.text).toBe("Orc Level: 1   XP: 160/300");
    expect(read(new TextEncoder().encode("#Hint_press_buy\0"))).toBeUndefined();
  });
});
