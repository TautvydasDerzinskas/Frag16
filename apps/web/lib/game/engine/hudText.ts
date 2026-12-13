// A plugin's HUD text (AMX Mod X's set_hudmessage and show_hudmessage, TE_TEXTMESSAGE), as the engine hands it to the
// client: the client's HudText handler gets only the channel's name ("TextMessage1"), and looks the text up in the
// engine's table of channels, cl_textmessage[]:
//   client_textmessage_t { int effect; byte r1, g1, b1, a1, r2, g2, b2, a2;
//                          float x, y, fadein, fadeout, holdtime, fxtime; const char *pName, *pMessage; }
// The name the handler gets is the entry's own pName, so its address finds the entry.
import { type EngineRuntime, heap, readCString } from "./runtime";

/** From an entry's pName field back to its x, and on to pMessage. */
const X_FROM_NAME = -24;
const MESSAGE_FROM_NAME = 4;
const MAX_TEXT = 2048;

export type HudText = { channel: number; text: string; x: number; y: number };

/** The address of the pName field that points at `nameAt`, in `bytes[from, to)`; undefined if none. Pure. */
export function findTextEntry(bytes: Uint8Array, from: number, to: number, nameAt: number): number | undefined {
  const start = Math.max(0, Math.ceil(from / 4) * 4);
  const end = Math.min(bytes.length, to) & ~3;
  if (end <= start) return undefined;
  const words = new Uint32Array(bytes.buffer, bytes.byteOffset + start, (end - start) / 4);
  const at = words.indexOf(nameAt);
  return at === -1 ? undefined : start + at * 4;
}

/** The channel's text and where it shows (0–1 of the screen, -1 centred), from the entry's pName field. Pure. */
export function readTextEntry(bytes: Uint8Array, nameField: number, channel: number): HudText {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    channel,
    text: readCString(bytes, view.getUint32(nameField + MESSAGE_FROM_NAME, true), MAX_TEXT),
    x: view.getFloat32(nameField + X_FROM_NAME, true),
    y: view.getFloat32(nameField + X_FROM_NAME + 4, true),
  };
}

/** Reads the text behind a HudText call's name; undefined for a server's own HudText (a titles.txt name). */
export type HudTextReader = (name: Uint8Array) => HudText | undefined;

export function hudTextReader(rt: EngineRuntime): HudTextReader {
  const entries = new Map<number, number | undefined>();
  return (name) => {
    const channel = new TextDecoder().decode(name).match(/^TextMessage(\d)\0?$/)?.[1];
    if (channel === undefined) return undefined;
    const nameAt = name.byteOffset;
    if (!entries.has(nameAt))
      entries.set(nameAt, findTextEntry(heap(rt), rt.staticData.from, rt.staticData.to, nameAt));
    const entry = entries.get(nameAt);
    return entry === undefined ? undefined : readTextEntry(heap(rt), entry, Number(channel));
  };
}
