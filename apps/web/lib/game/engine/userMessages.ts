// Hears the server's HUD messages (health, money, scores, menus…) as the game's client module receives them.
//
// The engine keeps the client's message handlers in a fixed table, one entry per message the client hooked:
// `{ char name[32]; int number; int size; int func; }` (cl_user_message_t in Xash3D FWGS), where `func` is the
// handler's slot in the function table. We find the table by name, and put a small WebAssembly trampoline in each
// handler's slot that calls our code first and then the original handler, so the game keeps working as before.
import { type EngineRuntime, heap, readCString } from "./runtime";

const NAME_SIZE = 32;
const ENTRY_SIZE = NAME_SIZE + 12;
const MAX_MESSAGES = 197;

export type UserMessageEntry = { name: string; address: number; func: number };

const isNameByte = (b: number) => b >= 0x20 && b < 0x7f;

/** Reads the entry at `address`, or undefined when it doesn't look like a hooked message. */
function entryAt(bytes: Uint8Array, view: DataView, address: number, tableSize: number): UserMessageEntry | undefined {
  if (address < 0 || address + ENTRY_SIZE > bytes.length) return undefined;
  let length = 0;
  while (length < NAME_SIZE && bytes[address + length] !== 0) {
    if (!isNameByte(bytes[address + length]!)) return undefined;
    length++;
  }
  if (length === 0 || length === NAME_SIZE) return undefined;
  const func = view.getInt32(address + NAME_SIZE + 8, true);
  if (func <= 0 || func >= tableSize) return undefined;
  return { name: readCString(bytes, address, NAME_SIZE), address, func };
}

/**
 * Finds the engine's table of hooked messages in `bytes[from, to)`, by locating `probe` (a message every Counter-Strike
 * client hooks) and checking its neighbours share the table's layout. Pure, so it is tested on a made-up memory.
 */
export function findUserMessages(
  bytes: Uint8Array,
  from: number,
  to: number,
  tableSize: number,
  probe = "ScoreInfo",
): UserMessageEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const needle = new TextEncoder().encode(probe);
  for (let at = bytes.indexOf(needle[0]!, from); at !== -1 && at < to; at = bytes.indexOf(needle[0]!, at + 1)) {
    if (at % 4 !== 0 || bytes[at + needle.length] !== 0 || !needle.every((b, i) => bytes[at + i] === b)) continue;
    const hit = entryAt(bytes, view, at, tableSize);
    if (!hit) continue;
    // A lone string that happens to match isn't the table: the table has a hooked message next to this one.
    if (!entryAt(bytes, view, at - ENTRY_SIZE, tableSize) && !entryAt(bytes, view, at + ENTRY_SIZE, tableSize))
      continue;
    let start = at;
    while (at - start < MAX_MESSAGES * ENTRY_SIZE && entryAt(bytes, view, start - ENTRY_SIZE, tableSize))
      start -= ENTRY_SIZE;
    const entries: UserMessageEntry[] = [];
    for (let a = start; entries.length < MAX_MESSAGES; a += ENTRY_SIZE) {
      const entry = entryAt(bytes, view, a, tableSize);
      if (!entry) break;
      entries.push(entry);
    }
    return entries;
  }
  return [];
}

// (module (import "e" "f" (func (param i32 i32 i32) (result i32))) (export "f" (func 0))): re-exporting an imported
// JavaScript function makes it a WebAssembly function, which the function table accepts.
const TRAMPOLINE = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x01, 0x60, 0x03, 0x7f, 0x7f, 0x7f, 0x01, 0x7f, 0x02,
  0x07, 0x01, 0x01, 0x65, 0x01, 0x66, 0x00, 0x00, 0x07, 0x05, 0x01, 0x01, 0x66, 0x00, 0x00,
]);
let trampoline: WebAssembly.Module | undefined;

type Handler = (name: number, size: number, data: number) => number;

/** Wraps a JavaScript function as a WebAssembly function with the message handler's signature. */
export function asWasmHandler(fn: Handler): Handler {
  trampoline ??= new WebAssembly.Module(TRAMPOLINE);
  return new WebAssembly.Instance(trampoline, { e: { f: fn } }).exports.f as Handler;
}

/**
 * What to do with one message. Gets the message's bytes, which it may change before the game's handler reads them.
 * Returns false to keep the message from the game's own HUD (a screen of ours replaces it).
 */
export type MessageListener = (data: Uint8Array) => boolean | void;

export type MessageHooks = {
  /** Names of the messages now heard. */
  hooked: string[];
  /** Hands a made-up message to the game's own handler, as if the server had sent it. */
  inject(name: string, data: Uint8Array): void;
};

/** Hooks every message in `listeners` that the client registered. Call once, after the engine started (main()). */
export function hookUserMessages(
  rt: EngineRuntime,
  listeners: Record<string, MessageListener>,
  onError: (error: unknown) => void,
): MessageHooks {
  const entries = findUserMessages(heap(rt), rt.staticData.from, rt.staticData.to, rt.table.length);
  if (!entries.length) throw new Error("Couldn't find the game's HUD messages in the engine.");
  const originals = new Map<string, Handler>();
  const hooked: string[] = [];
  for (const entry of entries) {
    const original = rt.table.get(entry.func) as Handler | null;
    if (!original) continue;
    originals.set(entry.name, original);
    const listener = listeners[entry.name];
    if (!listener) continue;
    // The client shares one no-op handler between ItemStatus, Spectator and several other messages.
    // Only shared slots need the extra name check.
    const shared = entries.some((other) => other !== entry && other.func === entry.func);
    rt.table.set(
      entry.func,
      asWasmHandler((name, size, data) => {
        let pass = true;
        try {
          // A view, not a copy: a listener may change the bytes before the game reads them.
          if (!shared || readCString(heap(rt), name, NAME_SIZE) === entry.name)
            pass = listener(new Uint8Array(rt.memory.buffer, data, size)) !== false;
        } catch (error) {
          onError(error);
        }
        return pass ? original(name, size, data) : 1;
      }),
    );
    hooked.push(entry.name);
  }
  return {
    hooked,
    inject(name, data) {
      const original = originals.get(name);
      if (!original) return;
      const ptr = rt.exports.malloc(data.length + NAME_SIZE);
      if (!ptr) return;
      try {
        const bytes = heap(rt);
        const encoded = new TextEncoder().encode(name);
        bytes.set(encoded, ptr);
        bytes[ptr + encoded.length] = 0;
        bytes.set(data, ptr + NAME_SIZE);
        original(ptr, data.length, ptr + NAME_SIZE);
      } finally {
        rt.exports.free(ptr);
      }
    },
  };
}
