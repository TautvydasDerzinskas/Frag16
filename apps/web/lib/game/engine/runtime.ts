// Reaches into the running engine: its memory, its function table, and symbols of the engine and the game's client
// module. Captured once, as the engine's WebAssembly starts (see `captureRuntime` in boot.ts), so the in-game screens
// can read live game state and hear the server's HUD messages without drawing anything in the engine.

/** Engine exports we call. The engine is built with every symbol exported, so these exist in every build. */
type EngineExports = {
  malloc(size: number): number;
  free(ptr: number): void;
  dlsym(handle: number, name: number): number;
};

export type EngineRuntime = {
  memory: WebAssembly.Memory;
  table: WebAssembly.Table;
  exports: EngineExports;
  /** The engine's own static data, where its fixed tables live. */
  staticData: { from: number; to: number };
};

const numberOf = (value: unknown): number | undefined =>
  typeof value === "number" ? value : value instanceof WebAssembly.Global ? Number(value.value) : undefined;

/** Builds the runtime from the engine's instance and the imports Emscripten gave it. */
export function captureRuntime(instance: WebAssembly.Instance, imports: WebAssembly.Imports): EngineRuntime {
  const env = imports.env as Record<string, unknown>;
  const memory = env.memory;
  const table = env.__indirect_function_table;
  if (!(memory instanceof WebAssembly.Memory) || !(table instanceof WebAssembly.Table)) {
    throw new Error("The engine started without its memory or function table.");
  }
  const exports = instance.exports as unknown as EngineExports;
  for (const name of ["malloc", "free", "dlsym"] as const) {
    if (typeof exports[name] !== "function") throw new Error(`The engine doesn't export ${name}.`);
  }
  const from = numberOf(env.__memory_base) ?? 0;
  const heapBase = numberOf(env.__heap_base);
  // Without __heap_base, 64 MB comfortably covers the engine's static data (it is a few MB).
  const to = heapBase && heapBase > from ? heapBase : Math.min(memory.buffer.byteLength, from + 64 * 1024 * 1024);
  return { memory, table, exports, staticData: { from, to } };
}

/** The engine's memory as bytes. Taken fresh each time, in case the memory grew. */
export const heap = (rt: EngineRuntime): Uint8Array => new Uint8Array(rt.memory.buffer);

/** Reads a NUL-terminated string (UTF-8, as the engine stores names). */
export function readCString(bytes: Uint8Array, ptr: number, max = 256): string {
  if (!ptr) return "";
  let end = ptr;
  while (end < ptr + max && end < bytes.length && bytes[end] !== 0) end++;
  return new TextDecoder().decode(bytes.subarray(ptr, end));
}

/** Runs `run` with `text` as a C string in the engine's memory, then frees it. */
export function withCString<T>(rt: EngineRuntime, text: string, run: (ptr: number) => T): T {
  const encoded = new TextEncoder().encode(text);
  const ptr = rt.exports.malloc(encoded.length + 1);
  if (!ptr) throw new Error("The engine is out of memory.");
  try {
    const bytes = heap(rt);
    bytes.set(encoded, ptr);
    bytes[ptr + encoded.length] = 0;
    return run(ptr);
  } finally {
    rt.exports.free(ptr);
  }
}

/**
 * Finds a global symbol of the engine or of a library it loaded at start (the client module): the address of data,
 * or the table index of a function. 0 when there is no such symbol.
 */
export const symbol = (rt: EngineRuntime, name: string): number =>
  withCString(rt, name, (ptr) => rt.exports.dlsym(0, ptr));
