// A cache in front of the engine's WebGL context that drops the calls which change nothing (docs/game-client.md,
// Frame rate). In WebGL the engine's renderer draws through FWGS's GL2 shim with VAOs and no buffer mapping: for every
// primitive it binds one of 4,096 VAOs in turn, enables each attribute, binds and fills its buffer (bufferData), points
// the attribute at it, draws, then binds VAO 0 and buffer 0. A VAO comes round again with the very same attributes
// enabled and pointed at the very same buffers, and the unbinding is undone by the next primitive's binds, so most of
// those calls repeat state WebGL already holds; Emscripten's glue then asks WebGL for the index buffer binding at every
// VAO bind (getParameter). In a heavy scene those calls took about a third of the page's time.
//
// The cache keeps the VAO and ARRAY_BUFFER bindings as the engine last set them and gives them to WebGL only before a
// call that reads them, skips enabling, disabling and pointing an attribute as it already is, and answers the binding
// queries itself. Everything else goes straight to WebGL. It assumes it sees every call made on the context from its
// creation, which installing it as the context is created (keepGlState) makes sure of.
//
// It also refills a vertex buffer in place. Every primitive's bufferData gives its buffer new storage, which costs
// Chromium and Metal more than writing into the storage it has: a small upload (up to REUSE_BYTES) goes to WebGL as
// bufferSubData when it fits, and a buffer that it doesn't fit grows to the next power of two first. But only into a
// buffer last filled REFILL_FRAMES frames ago or more: the GPU may still be drawing from one filled since, and Metal
// would wait for it, which took a scene that comes round the 4,096 buffers within a frame from 35 to 29 frames a
// second. A buffer can then report a bigger size than the engine gave it (BUFFER_SIZE), and its bytes past the upload
// are an older one's, which a draw never reads: WebGL refuses a draw past a buffer's end, and the engine draws only
// what it uploaded.
//
// Hot paths are written for speed, not looks: fixed parameter lists (no rest arrays), typed arrays per VAO, and no
// allocation once the engine's VAOs are all known.

const ARRAY_BUFFER = 0x8892;
const ELEMENT_ARRAY_BUFFER = 0x8893;
const ARRAY_BUFFER_BINDING = 0x8894;
const ELEMENT_ARRAY_BUFFER_BINDING = 0x8895;
const VERTEX_ARRAY_BINDING = 0x85b5;
const STREAM_DRAW = 0x88e0;

/** The biggest upload refilled in place, so that the shim's 16,384 vertex buffers hold at most 32 MB between them. */
export const REUSE_BYTES = 2048;
/** The smallest storage a refilled buffer gets. */
const MIN_STORAGE = 256;
/**
 * Frames, counted by the renderer's one clear in each (R_Clear), before a buffer's storage is refilled: past the frames
 * Chromium and Metal keep in flight.
 */
export const REFILL_FRAMES = 4;

/** Attributes the cache keeps per VAO; a higher index goes straight to WebGL. WebGL 2 promises at least 16. */
const ATTRIBS = 32;
/** Numbers kept per attribute pointer: size, type, normalized, stride, offset. */
const FORMAT = 5;

type Buffer = WebGLBuffer | null;
/**
 * A buffer whose storage the cache knows (bytes), valid while `glStateSizes` matches its `sizes` count, and the frame
 * of its last small upload.
 */
type SizedBuffer = WebGLBuffer & { glStateStorage?: number; glStateSizes?: number; glStateFrame?: number };
type Vao = WebGLVertexArrayObject | null;

/** What WebGL holds for one VAO, as far as the cache knows it. */
type VaoState = {
  element: Buffer;
  /** 1 where the attribute is enabled. A new VAO has them all disabled. */
  enabled: Uint8Array;
  /** 1 where `buffers` and `format` hold the attribute's pointer. */
  known: Uint8Array;
  buffers: Buffer[];
  format: Float64Array;
  /** The buffer deletions it has seen (`generation`): after another one, its pointers are forgotten. */
  generation: number;
};

const freshVao = (generation: number): VaoState => ({
  element: null,
  enabled: new Uint8Array(ATTRIBS),
  known: new Uint8Array(ATTRIBS),
  buffers: Array.from<Buffer>({ length: ATTRIBS }).fill(null),
  format: new Float64Array(ATTRIBS * FORMAT),
  generation,
});

/** For tests and measurements: WebGL calls the cache made unnecessary, and uploads it refilled in place. */
export type GlStateCounts = { skipped: number; refilled: number };

type Native = (...args: unknown[]) => unknown;

/** The context's methods the cache goes in front of: a context that lacks any isn't WebGL 2, and is left as it is. */
const WRAPPED = [
  "bindVertexArray",
  "bindBuffer",
  "bufferData",
  "bufferSubData",
  "vertexAttribPointer",
  "vertexAttribIPointer",
  "enableVertexAttribArray",
  "disableVertexAttribArray",
  "drawArrays",
  "drawElements",
  "drawRangeElements",
  "drawArraysInstanced",
  "drawElementsInstanced",
  "vertexAttribDivisor",
  "getVertexAttrib",
  "getVertexAttribOffset",
  "getBufferParameter",
  "getBufferSubData",
  "copyBufferSubData",
  "getParameter",
  "clear",
  "deleteBuffer",
  "deleteVertexArray",
] as const;

/**
 * Puts the cache in front of `gl`'s methods. Call it once, before anything else uses the context. A context without
 * all of WebGL 2's methods it wraps gets no cache.
 */
export function cacheGlState(
  gl: WebGL2RenderingContext,
  counts: GlStateCounts = { skipped: 0, refilled: 0 },
): GlStateCounts {
  const methods = gl as unknown as Record<string, unknown>;
  if (!WRAPPED.every((name) => typeof methods[name] === "function")) return counts;
  const native = (name: (typeof WRAPPED)[number]): Native => (methods[name] as Native).bind(gl);
  const bindVertexArray = native("bindVertexArray");
  const bindBuffer = native("bindBuffer");
  const bufferData = native("bufferData");
  const bufferSubData = native("bufferSubData");
  const vertexAttribPointer = native("vertexAttribPointer");
  const vertexAttribIPointer = native("vertexAttribIPointer");
  const enableVertexAttribArray = native("enableVertexAttribArray");
  const disableVertexAttribArray = native("disableVertexAttribArray");
  const drawArrays = native("drawArrays");
  const drawElements = native("drawElements");
  const drawRangeElements = native("drawRangeElements");
  const getParameter = native("getParameter");
  const clear = native("clear");
  const deleteBuffer = native("deleteBuffer");
  const deleteVertexArray = native("deleteVertexArray");

  let generation = 0;
  // Storage the cache made stops counting after any bufferData it doesn't make itself, on a target it doesn't follow.
  let sizes = 0;
  let frame = 0;
  const vaos = new WeakMap<WebGLVertexArrayObject, VaoState>();
  let defaultVao = freshVao(generation);
  // The engine's bindings, and WebGL's.
  let vao: Vao = null;
  let state = defaultVao;
  let glVao: Vao = null;
  let arrayBuffer: Buffer = null;
  let glArrayBuffer: Buffer = null;

  const applyVao = () => {
    if (glVao !== vao) {
      bindVertexArray(vao);
      glVao = vao;
    }
  };
  const applyArrayBuffer = () => {
    if (glArrayBuffer !== arrayBuffer) {
      bindBuffer(ARRAY_BUFFER, arrayBuffer);
      glArrayBuffer = arrayBuffer;
    }
  };
  /** Before a call on `target`'s buffer: its binding as the engine set it. */
  const applyTarget = (target: number) => {
    if (target === ARRAY_BUFFER) applyArrayBuffer();
    else if (target === ELEMENT_ARRAY_BUFFER) applyVao();
  };
  const current = (): VaoState => {
    if (state.generation !== generation) {
      state.known.fill(0);
      state.generation = generation;
    }
    return state;
  };

  // Emscripten binds "none" as GL.vaos[0] or GL.buffers[0], which is undefined: WebGL takes it as null, and so does this.
  methods.bindVertexArray = (array: Vao | undefined) => {
    const next = array ?? null;
    vao = next;
    if (next === null) state = defaultVao;
    else {
      let known = vaos.get(next);
      if (!known) vaos.set(next, (known = freshVao(generation)));
      state = known;
    }
  };

  methods.bindBuffer = (target: number, bound: Buffer | undefined) => {
    const buffer = bound ?? null;
    if (target === ARRAY_BUFFER) {
      arrayBuffer = buffer;
      return;
    }
    if (target === ELEMENT_ARRAY_BUFFER) {
      // The index buffer belongs to the VAO: bound to the engine's.
      applyVao();
      if (state.element === buffer) {
        counts.skipped++;
        return;
      }
      state.element = buffer;
    }
    bindBuffer(target, buffer);
  };

  methods.vertexAttribPointer = (
    index: number,
    size: number,
    type: number,
    normalized: boolean,
    stride: number,
    offset: number,
  ) => {
    applyVao();
    if (index >= ATTRIBS) {
      applyArrayBuffer();
      vertexAttribPointer(index, size, type, normalized, stride, offset);
      return;
    }
    const vaoState = current();
    const format = vaoState.format;
    const at = index * FORMAT;
    const norm = normalized ? 1 : 0;
    if (
      vaoState.known[index] === 1 &&
      vaoState.buffers[index] === arrayBuffer &&
      format[at] === size &&
      format[at + 1] === type &&
      format[at + 2] === norm &&
      format[at + 3] === stride &&
      format[at + 4] === offset
    ) {
      counts.skipped++;
      return;
    }
    applyArrayBuffer();
    vertexAttribPointer(index, size, type, normalized, stride, offset);
    vaoState.known[index] = 1;
    vaoState.buffers[index] = arrayBuffer;
    format[at] = size;
    format[at + 1] = type;
    format[at + 2] = norm;
    format[at + 3] = stride;
    format[at + 4] = offset;
  };

  methods.vertexAttribIPointer = (index: number, size: number, type: number, stride: number, offset: number) => {
    applyVao();
    applyArrayBuffer();
    vertexAttribIPointer(index, size, type, stride, offset);
    // Not a pointer the cache compares: the next vertexAttribPointer on it goes to WebGL.
    if (index < ATTRIBS) current().known[index] = 0;
  };

  methods.enableVertexAttribArray = (index: number) => {
    applyVao();
    if (index < ATTRIBS) {
      if (state.enabled[index] === 1) {
        counts.skipped++;
        return;
      }
      state.enabled[index] = 1;
    }
    enableVertexAttribArray(index);
  };

  methods.disableVertexAttribArray = (index: number) => {
    applyVao();
    if (index < ATTRIBS) {
      if (state.enabled[index] === 0) {
        counts.skipped++;
        return;
      }
      state.enabled[index] = 0;
    }
    disableVertexAttribArray(index);
  };

  methods.drawArrays = (mode: number, first: number, count: number) => {
    applyVao();
    drawArrays(mode, first, count);
  };
  methods.drawElements = (mode: number, count: number, type: number, offset: number) => {
    applyVao();
    drawElements(mode, count, type, offset);
  };
  methods.drawRangeElements = (
    mode: number,
    start: number,
    end: number,
    count: number,
    type: number,
    offset: number,
  ) => {
    applyVao();
    drawRangeElements(mode, start, end, count, type, offset);
  };
  // The rest that read the VAO or a buffer binding, rarely called: their bindings first, then WebGL as asked.
  for (const name of [
    "drawArraysInstanced",
    "drawElementsInstanced",
    "vertexAttribDivisor",
    "getVertexAttrib",
    "getVertexAttribOffset",
  ] as const) {
    const call = native(name);
    methods[name] = (...args: unknown[]) => {
      applyVao();
      return call(...args);
    };
  }
  for (const name of ["getBufferParameter", "getBufferSubData"] as const) {
    const call = native(name);
    methods[name] = (...args: unknown[]) => {
      applyTarget(args[0] as number);
      return call(...args);
    };
  }
  const copyBufferSubData = native("copyBufferSubData");
  methods.copyBufferSubData = (...args: unknown[]) => {
    applyTarget(args[0] as number);
    applyTarget(args[1] as number);
    return copyBufferSubData(...args);
  };

  // WebGL picks bufferData's and bufferSubData's overloads by how many arguments come, so they go on as they came.
  methods.bufferData = function (target: number, data: unknown, usage: number, srcOffset?: number, length?: number) {
    applyTarget(target);
    if (target === ARRAY_BUFFER && arrayBuffer !== null) {
      const buffer = arrayBuffer as SizedBuffer;
      // Emscripten's upload from its memory: (target, HEAPU8, usage, address, bytes).
      const bytes = arguments.length === 5 ? (length as number) * (data as Uint8Array).BYTES_PER_ELEMENT : 0;
      if (usage === STREAM_DRAW && bytes > 0 && bytes <= REUSE_BYTES) {
        const last = buffer.glStateFrame;
        buffer.glStateFrame = frame;
        if (last !== undefined && frame - last < REFILL_FRAMES) {
          // Filled too recently: new storage as asked, of the upload's size.
          bufferData(ARRAY_BUFFER, data, usage, srcOffset, length);
          buffer.glStateStorage = bytes;
          buffer.glStateSizes = sizes;
          return;
        }
        let storage = buffer.glStateSizes === sizes ? (buffer.glStateStorage ?? 0) : 0;
        if (bytes > storage) {
          storage = storage || MIN_STORAGE;
          while (storage < bytes) storage *= 2;
          bufferData(ARRAY_BUFFER, storage, STREAM_DRAW);
          buffer.glStateStorage = storage;
          buffer.glStateSizes = sizes;
        } else counts.refilled++;
        bufferSubData(ARRAY_BUFFER, 0, data, srcOffset, length);
        return;
      }
      buffer.glStateStorage = 0;
    } else if (target !== ELEMENT_ARRAY_BUFFER) sizes++;
    if (arguments.length <= 3) bufferData(target, data, usage);
    else if (arguments.length === 4) bufferData(target, data, usage, srcOffset);
    else bufferData(target, data, usage, srcOffset, length);
  };
  methods.bufferSubData = function (
    target: number,
    offset: number,
    data: unknown,
    srcOffset?: number,
    length?: number,
  ) {
    applyTarget(target);
    if (arguments.length <= 3) bufferSubData(target, offset, data);
    else if (arguments.length === 4) bufferSubData(target, offset, data, srcOffset);
    else bufferSubData(target, offset, data, srcOffset, length);
  };

  methods.clear = (mask: number) => {
    frame++;
    clear(mask);
  };

  methods.getParameter = (name: number) => {
    if (name === ELEMENT_ARRAY_BUFFER_BINDING) return state.element;
    if (name === ARRAY_BUFFER_BINDING) return arrayBuffer;
    if (name === VERTEX_ARRAY_BINDING) return vao;
    return getParameter(name);
  };

  methods.deleteBuffer = (buffer: Buffer | undefined) => {
    if (buffer) {
      // WebGL unbinds a deleted buffer where it's bound now: the same bindings as the engine's first.
      applyVao();
      applyArrayBuffer();
      if (arrayBuffer === buffer) arrayBuffer = glArrayBuffer = null;
      if (state.element === buffer) state.element = null;
      // Pointers at it are forgotten in every VAO, as each is next used.
      generation++;
    }
    deleteBuffer(buffer);
  };

  methods.deleteVertexArray = (array: Vao | undefined) => {
    if (array) {
      // Deleting the bound VAO binds the default one.
      if (glVao === array) glVao = null;
      if (vao === array) {
        vao = null;
        state = defaultVao;
      }
      vaos.delete(array);
    }
    deleteVertexArray(array);
  };

  // A lost context comes back with nothing bound and nothing known.
  const canvas = (gl as { canvas?: unknown }).canvas;
  if (canvas && typeof (canvas as EventTarget).addEventListener === "function")
    (canvas as EventTarget).addEventListener("webglcontextrestored", () => {
      generation++;
      sizes++;
      defaultVao = freshVao(generation);
      vao = glVao = null;
      state = defaultVao;
      arrayBuffer = glArrayBuffer = null;
    });

  return counts;
}

type ContextCanvas = { getContext: (type: string, attributes?: object) => unknown };

/**
 * Puts the cache in front of the WebGL 2 context `canvas` gives out, as it's created, before anyone calls it. Install
 * it before the other context hooks (engine/display.ts), so that theirs call through it.
 */
export function keepGlState(canvas: ContextCanvas, counts?: GlStateCounts): void {
  const original = canvas.getContext.bind(canvas);
  const cached = new WeakSet<object>();
  canvas.getContext = (type: string, attributes?: object) => {
    const context = original(type, attributes);
    if (type === "webgl2" && context && typeof context === "object" && !cached.has(context)) {
      cached.add(context);
      cacheGlState(context as WebGL2RenderingContext, counts);
    }
    return context;
  };
}
