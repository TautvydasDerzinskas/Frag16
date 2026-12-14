import { describe, expect, it } from "vitest";
import { forceContext, overridePixelRatio, renewTemporaryIndexStorage, watchDraws } from "./display";

describe("the engine's display", () => {
  it("answers the engine's pixel ratio import with the chosen ratio", () => {
    const imports = { env: { emscripten_get_device_pixel_ratio: () => 2, other: () => 0 } };
    let ratio = 0.8;
    expect(overridePixelRatio(imports, () => ratio)).toBe(true);
    const ask = imports.env.emscripten_get_device_pixel_ratio;
    expect(ask()).toBe(0.8);
    ratio = 1.5;
    expect(ask()).toBe(1.5);
    // A broken ratio would size the canvas to nothing.
    for (ratio of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(ask()).toBe(1);
  });

  it("keeps the import's signature, which Emscripten needs to put it in the function table", () => {
    const original = Object.assign(() => 2, { sig: "d" });
    const imports = { env: { emscripten_get_device_pixel_ratio: original as () => number } };
    overridePixelRatio(imports, () => 0.8);
    expect(imports.env.emscripten_get_device_pixel_ratio).not.toBe(original);
    expect((imports.env.emscripten_get_device_pixel_ratio as { sig?: string }).sig).toBe("d");
  });

  it("leaves imports without the entry alone", () => {
    expect(overridePixelRatio({}, () => 1)).toBe(false);
    expect(overridePixelRatio({ env: { emscripten_get_device_pixel_ratio: 2 } }, () => 1)).toBe(false);
  });

  const asking = () => {
    const asked: [string, object | undefined][] = [];
    const canvas = {
      getContext: (type: string, attributes?: object) => {
        asked.push([type, attributes]);
        return null;
      },
    };
    return { asked, canvas };
  };

  it("makes WebGL contexts opaque, on the faster GPU, and multisampled or not, whatever their creator asks", () => {
    const { asked, canvas } = asking();
    forceContext(canvas, false);
    // The engine asks for 8 bits of alpha, which made the canvas one the browser blends with the page.
    canvas.getContext("webgl2", { antialias: true, alpha: true, depth: true });
    canvas.getContext("2d", { alpha: true });
    expect(asked).toEqual([
      ["webgl2", { antialias: false, alpha: false, depth: true, powerPreference: "high-performance" }],
      ["2d", { alpha: true }],
    ]);
  });

  it("leaves multisampling as asked when the player picked nothing", () => {
    const { asked, canvas } = asking();
    forceContext(canvas);
    canvas.getContext("webgl2", { antialias: true, alpha: true });
    expect(asked).toEqual([["webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" }]]);
  });

  /** A WebGL context's buffer calls, with the index buffer Emscripten or the engine bound. */
  const indexContext = (bound: object | null) => {
    const calls: unknown[][] = [];
    const gl = {
      ELEMENT_ARRAY_BUFFER: 0x8893,
      ELEMENT_ARRAY_BUFFER_BINDING: 0x8895,
      ARRAY_BUFFER: 0x8892,
      DYNAMIC_DRAW: 0x88e8,
      getParameter: (name: number) => (name === 0x8895 ? bound : undefined),
      bufferData: (...a: unknown[]) => void calls.push(["bufferData", ...a]),
      bufferSubData: (...a: unknown[]) => void calls.push(["bufferSubData", ...a]),
    };
    const canvas = { getContext: (_type: string) => gl };
    renewTemporaryIndexStorage(canvas);
    return { calls, canvas, gl: canvas.getContext("webgl2") as typeof gl };
  };

  it("gives Emscripten's temporary index buffer new storage at each write, so Chrome doesn't wait for the GPU", () => {
    // Emscripten's temporary buffers are unnamed; it copies a model's indices into one before each draw.
    const { calls, gl } = indexContext({});
    const indices = new Uint8Array([0, 0, 1, 0, 2, 0]);
    gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, indices);
    expect(calls).toEqual([["bufferData", gl.ELEMENT_ARRAY_BUFFER, indices, gl.DYNAMIC_DRAW]]);
  });

  it("writes into the engine's own buffers, other targets and partial copies as asked", () => {
    const data = new Uint8Array(8);
    const named = indexContext({ name: 3 });
    named.gl.bufferSubData(named.gl.ELEMENT_ARRAY_BUFFER, 0, data);
    const temporary = indexContext({});
    temporary.gl.bufferSubData(temporary.gl.ARRAY_BUFFER, 0, data);
    temporary.gl.bufferSubData(temporary.gl.ELEMENT_ARRAY_BUFFER, 16, data);
    temporary.gl.bufferSubData(temporary.gl.ELEMENT_ARRAY_BUFFER, 0, data, 2, 4);
    const none = indexContext(null);
    none.gl.bufferSubData(none.gl.ELEMENT_ARRAY_BUFFER, 0, data);
    expect(named.calls).toEqual([["bufferSubData", 0x8893, 0, data]]);
    expect(temporary.calls).toEqual([
      ["bufferSubData", 0x8892, 0, data],
      ["bufferSubData", 0x8893, 16, data],
      ["bufferSubData", 0x8893, 0, data, 2, 4],
    ]);
    expect(none.calls).toEqual([["bufferSubData", 0x8893, 0, data]]);
  });

  it("renews index storage once per context, however often it's asked for", () => {
    const { calls, canvas, gl } = indexContext({});
    const wrapped = gl.bufferSubData;
    expect(canvas.getContext("webgl2")).toBe(gl);
    expect(gl.bufferSubData).toBe(wrapped);
    gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, new Uint8Array(2));
    expect(calls.map(([name]) => name)).toEqual(["bufferData"]);
  });

  it("tells when the WebGL context is cleared, the engine's sign that it draws", () => {
    const cleared: number[] = [];
    const gl = { clear: (mask: number) => void cleared.push(mask) };
    const flat = { clear: () => {} };
    const canvas = { getContext: (type: string) => (type === "2d" ? flat : gl) };
    let draws = 0;
    watchDraws(canvas, () => draws++);
    const context = canvas.getContext("webgl2") as typeof gl;
    // The engine may ask again; the same context is wrapped once.
    expect(canvas.getContext("webgl2")).toBe(context);
    context.clear(0x4000);
    context.clear(0x100);
    expect(draws).toBe(2);
    expect(cleared).toEqual([0x4000, 0x100]);
    (canvas.getContext("2d") as typeof flat).clear();
    expect(draws).toBe(2);
  });
});
