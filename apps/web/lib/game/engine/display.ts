// How big the engine draws, the WebGL context it draws into, and when it draws, set as it starts. Its SDL window sizes
// the canvas to the canvas's CSS size times the device pixel ratio it asks Emscripten for
// (emscripten_get_device_pixel_ratio, an import of the engine's WebAssembly), so answering that import with another
// ratio draws at another resolution, which the browser stretches to the canvas. The WebGL renderer ignores the engine's
// own vid_scale.

export type Display = {
  /** Device pixels per CSS pixel to draw at; asked again whenever the window changes size. */
  pixelRatio?: () => number;
  /** Multisampled edges on the WebGL canvas; the browser's default when absent. */
  antialias?: boolean;
};

/** Answers the engine's pixel ratio import with `ratio`. False when the imports have no such entry. */
export function overridePixelRatio(imports: WebAssembly.Imports, ratio: () => number): boolean {
  const env = imports.env as Record<string, unknown> | undefined;
  const original = env?.emscripten_get_device_pixel_ratio;
  if (!env || typeof original !== "function") return false;
  const replacement = () => {
    const r = ratio();
    return Number.isFinite(r) && r > 0 ? r : 1;
  };
  // Emscripten needs the signature to put a JavaScript import in the function table, should a library take its address.
  const { sig } = original as { sig?: unknown };
  if (sig !== undefined) Object.assign(replacement, { sig });
  env.emscripten_get_device_pixel_ratio = replacement;
  return true;
}

type ContextCanvas = { getContext: (type: string, attributes?: object) => unknown };

/**
 * Sets these on every WebGL context `canvas` gives out, whatever its creator asks: opaque, because the engine asks for
 * an alpha channel it never reads, and the browser would blend the whole canvas with the page behind it in every
 * frame; the faster GPU, on a computer with two; and multisampled edges or not, when `antialias` is given.
 */
export function forceContext(canvas: ContextCanvas, antialias?: boolean): void {
  const forced = {
    alpha: false,
    powerPreference: "high-performance",
    ...(antialias === undefined ? {} : { antialias }),
  };
  const original = canvas.getContext.bind(canvas);
  canvas.getContext = (type: string, attributes?: object) =>
    original(type, /webgl/.test(type) ? { ...attributes, ...forced } : attributes);
}

type Clearing = { clear: (mask: number) => void };

/**
 * Calls `onDraw` whenever a WebGL context `canvas` gives out is cleared, which the engine's renderer does in every
 * frame it draws (R_Clear) and in no tick it skips. Asking for the context again doesn't wrap it twice.
 */
export function watchDraws(canvas: ContextCanvas, onDraw: () => void): void {
  const original = canvas.getContext.bind(canvas);
  const watched = new WeakSet<object>();
  canvas.getContext = (type: string, attributes?: object) => {
    const context = original(type, attributes);
    if (/webgl/.test(type) && context && typeof context === "object" && !watched.has(context)) {
      watched.add(context);
      const gl = context as Clearing;
      const clear = gl.clear.bind(gl);
      gl.clear = (mask: number) => {
        onDraw();
        clear(mask);
      };
    }
    return context;
  };
}
