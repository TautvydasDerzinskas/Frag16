import { describe, expect, it } from "vitest";
import { renewTemporaryIndexStorage } from "./display";
import { REFILL_FRAMES, REUSE_BYTES, cacheGlState, keepGlState } from "./glState";

const ARRAY_BUFFER = 0x8892;
const ELEMENT_ARRAY_BUFFER = 0x8893;
const ARRAY_BUFFER_BINDING = 0x8894;
const ELEMENT_ARRAY_BUFFER_BINDING = 0x8895;
const VERTEX_ARRAY_BINDING = 0x85b5;
const FLOAT = 0x1406;
const STREAM_DRAW = 0x88e0;
const STATIC_DRAW = 0x88e4;
const COPY_WRITE_BUFFER = 0x8f37;
const TRIANGLE_FAN = 6;
const MAX_TEXTURE_SIZE = 0x0d33;

const NAMES = [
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
  "deleteBuffer",
  "deleteVertexArray",
  "clear",
] as const;

/** A WebGL 2 context that records the calls that reach it, with the arguments as they came. */
function fakeGl() {
  const calls: [string, ...unknown[]][] = [];
  const gl: Record<string, unknown> = {};
  for (const name of NAMES)
    gl[name] = (...args: unknown[]) => {
      calls.push([name, ...args]);
      return name === "getParameter" ? "from WebGL" : undefined;
    };
  return { gl: gl as unknown as WebGL2RenderingContext, calls };
}

const vao = (name: string) => ({ name }) as unknown as WebGLVertexArrayObject;
const buffer = (name: string) => ({ name }) as unknown as WebGLBuffer;

/** The frames a buffer waits for before its storage is refilled, each with the renderer's clear, left out of `calls`. */
function framesPass(gl: WebGL2RenderingContext, calls: unknown[]) {
  const before = calls.length;
  for (let i = 0; i < REFILL_FRAMES; i++) gl.clear(0x100);
  calls.length = before;
}

/** One primitive as the engine's GL2 shim draws it in WebGL: VAO, attributes, upload, draw, unbind. */
function drawPrimitive(gl: WebGL2RenderingContext, array: WebGLVertexArrayObject, buffers: WebGLBuffer[]) {
  gl.bindVertexArray(array);
  buffers.forEach((b, i) => {
    gl.enableVertexAttribArray(i);
    gl.bindBuffer(ARRAY_BUFFER, b);
    gl.bufferData(ARRAY_BUFFER, new Float32Array(12), STREAM_DRAW, 0, 12);
    gl.vertexAttribPointer(i, 3, FLOAT, false, 0, 0);
  });
  gl.drawArrays(TRIANGLE_FAN, 0, 4);
  gl.bindVertexArray(null);
  gl.bindBuffer(ARRAY_BUFFER, null);
}

describe("the WebGL state cache", () => {
  it("sends a VAO's attributes once, then only the binds, uploads and draws", () => {
    const { gl, calls } = fakeGl();
    const counts = cacheGlState(gl);
    const [a, b] = [vao("a"), vao("b")];
    const buffers = [buffer("pos"), buffer("uv")];

    drawPrimitive(gl, a, buffers);
    expect(calls.map((c) => c[0])).toEqual([
      "bindVertexArray",
      "enableVertexAttribArray",
      "bindBuffer",
      "bufferData",
      "bufferSubData",
      "vertexAttribPointer",
      "enableVertexAttribArray",
      "bindBuffer",
      "bufferData",
      "bufferSubData",
      "vertexAttribPointer",
      "drawArrays",
    ]);

    // Another VAO: its own attributes, set once too. Back to the first frames later: nothing but what changes, and the
    // uploads refill the buffers' storage.
    drawPrimitive(gl, b, buffers);
    framesPass(gl, calls);
    calls.length = 0;
    drawPrimitive(gl, a, buffers);
    expect(calls.map((c) => c[0])).toEqual([
      "bindVertexArray",
      "bindBuffer",
      "bufferSubData",
      "bindBuffer",
      "bufferSubData",
      "drawArrays",
    ]);
    expect(calls[0]).toEqual(["bindVertexArray", a]);
    expect(counts).toEqual({ skipped: 4, refilled: 2 });
  });

  it("refills a small stream upload in place, its storage grown to a power of two", () => {
    const { gl, calls } = fakeGl();
    const counts = cacheGlState(gl);
    const heap = new Uint8Array(65536);
    const pos = buffer("pos");
    gl.bindBuffer(ARRAY_BUFFER, pos);
    gl.bufferData(ARRAY_BUFFER, heap, STREAM_DRAW, 100, 48);
    framesPass(gl, calls);
    gl.bufferData(ARRAY_BUFFER, heap, STREAM_DRAW, 200, 256);
    framesPass(gl, calls);
    gl.bufferData(ARRAY_BUFFER, heap, STREAM_DRAW, 300, 257);
    expect(calls).toEqual([
      ["bindBuffer", ARRAY_BUFFER, pos],
      ["bufferData", ARRAY_BUFFER, 256, STREAM_DRAW],
      ["bufferSubData", ARRAY_BUFFER, 0, heap, 100, 48],
      ["bufferSubData", ARRAY_BUFFER, 0, heap, 200, 256],
      ["bufferData", ARRAY_BUFFER, 512, STREAM_DRAW],
      ["bufferSubData", ARRAY_BUFFER, 0, heap, 300, 257],
    ]);
    expect(counts.refilled).toBe(1);

    // Sizes count bytes, and the view's own elements go on to WebGL.
    framesPass(gl, calls);
    calls.length = 0;
    const floats = new Float32Array(heap.buffer);
    gl.bufferData(ARRAY_BUFFER, floats, STREAM_DRAW, 10, 128);
    expect(calls).toEqual([["bufferSubData", ARRAY_BUFFER, 0, floats, 10, 128]]);
    framesPass(gl, calls);
    gl.bufferData(ARRAY_BUFFER, floats, STREAM_DRAW, 10, 129);
    expect(calls.at(-2)).toEqual(["bufferData", ARRAY_BUFFER, 1024, STREAM_DRAW]);
  });

  it("gives a bigger upload new storage as asked, and grows the buffer's own again after it", () => {
    const { gl, calls } = fakeGl();
    cacheGlState(gl);
    const heap = new Uint8Array(65536);
    gl.bindBuffer(ARRAY_BUFFER, buffer("pos"));
    gl.bufferData(ARRAY_BUFFER, heap, STREAM_DRAW, 0, 48);
    calls.length = 0;
    gl.bufferData(ARRAY_BUFFER, heap, STREAM_DRAW, 0, REUSE_BYTES + 1);
    framesPass(gl, calls);
    gl.bufferData(ARRAY_BUFFER, heap, STREAM_DRAW, 0, 48);
    expect(calls).toEqual([
      ["bufferData", ARRAY_BUFFER, heap, STREAM_DRAW, 0, REUSE_BYTES + 1],
      ["bufferData", ARRAY_BUFFER, 256, STREAM_DRAW],
      ["bufferSubData", ARRAY_BUFFER, 0, heap, 0, 48],
    ]);
  });

  it("gives a buffer filled in the last frames new storage as asked, which the GPU may still be drawing from", () => {
    const { gl, calls } = fakeGl();
    const counts = cacheGlState(gl);
    const heap = new Uint8Array(1024);
    gl.bindBuffer(ARRAY_BUFFER, buffer("pos"));
    gl.bufferData(ARRAY_BUFFER, heap, STREAM_DRAW, 0, 48);
    for (let i = 1; i < REFILL_FRAMES; i++) gl.clear(0x100);
    expect(calls.at(-1)).toEqual(["clear", 0x100]);
    calls.length = 0;
    gl.bufferData(ARRAY_BUFFER, heap, STREAM_DRAW, 64, 32);
    expect(calls).toEqual([["bufferData", ARRAY_BUFFER, heap, STREAM_DRAW, 64, 32]]);
    // Its storage is the upload's size: refilled once the frames pass since that upload.
    framesPass(gl, calls);
    gl.bufferData(ARRAY_BUFFER, heap, STREAM_DRAW, 96, 32);
    expect(calls.at(-1)).toEqual(["bufferSubData", ARRAY_BUFFER, 0, heap, 96, 32]);
    expect(counts.refilled).toBe(1);
  });

  it("leaves the uploads it doesn't refill as they came", () => {
    const { gl, calls } = fakeGl();
    const counts = cacheGlState(gl);
    const heap = new Uint8Array(1024);
    const pos = buffer("pos");
    gl.bindBuffer(ARRAY_BUFFER, pos);
    gl.bufferData(ARRAY_BUFFER, heap, STATIC_DRAW, 0, 48);
    gl.bufferData(ARRAY_BUFFER, 48, STREAM_DRAW);
    gl.bufferData(ARRAY_BUFFER, heap, STREAM_DRAW, 4);
    gl.bufferData(ARRAY_BUFFER, new DataView(heap.buffer), STREAM_DRAW, 0, 48);
    gl.bufferData(ARRAY_BUFFER, heap, STREAM_DRAW, 0, 0);
    gl.bindBuffer(ARRAY_BUFFER, null);
    gl.bufferData(ARRAY_BUFFER, heap, STREAM_DRAW, 0, 48);
    expect(calls.map((c) => c[0])).toEqual(["bindBuffer", ...Array(5).fill("bufferData"), "bindBuffer", "bufferData"]);
    expect(counts.refilled).toBe(0);
  });

  it("makes a buffer's storage again after a bufferData on a target it doesn't follow", () => {
    const { gl, calls } = fakeGl();
    cacheGlState(gl);
    const heap = new Uint8Array(1024);
    const [a, pos] = [vao("a"), buffer("pos")];
    gl.bindBuffer(ARRAY_BUFFER, pos);
    gl.bufferData(ARRAY_BUFFER, heap, STREAM_DRAW, 0, 48);
    // An index buffer can't be a vertex buffer in WebGL: its uploads change nothing here.
    gl.bindVertexArray(a);
    gl.bufferData(ELEMENT_ARRAY_BUFFER, 64, STREAM_DRAW);
    framesPass(gl, calls);
    calls.length = 0;
    gl.bufferData(ARRAY_BUFFER, heap, STREAM_DRAW, 0, 48);
    expect(calls).toEqual([["bufferSubData", ARRAY_BUFFER, 0, heap, 0, 48]]);
    // Another target's buffer may be this one.
    gl.bufferData(COPY_WRITE_BUFFER, 64, STREAM_DRAW);
    framesPass(gl, calls);
    calls.length = 0;
    gl.bufferData(ARRAY_BUFFER, heap, STREAM_DRAW, 0, 48);
    expect(calls).toEqual([
      ["bufferData", ARRAY_BUFFER, 256, STREAM_DRAW],
      ["bufferSubData", ARRAY_BUFFER, 0, heap, 0, 48],
    ]);
  });

  it("takes Emscripten's undefined for none, as WebGL does", () => {
    const { gl, calls } = fakeGl();
    cacheGlState(gl);
    const [a, pos] = [vao("a"), buffer("pos")];
    const none = undefined as unknown as null;
    gl.bindVertexArray(a);
    gl.bindBuffer(ARRAY_BUFFER, pos);
    gl.drawArrays(TRIANGLE_FAN, 0, 4);
    gl.bindVertexArray(none);
    gl.bindBuffer(ARRAY_BUFFER, none);
    expect(gl.getParameter(VERTEX_ARRAY_BINDING)).toBeNull();
    expect(gl.getParameter(ARRAY_BUFFER_BINDING)).toBeNull();
    gl.bindBuffer(ELEMENT_ARRAY_BUFFER, none);
    calls.length = 0;
    gl.drawArrays(TRIANGLE_FAN, 0, 4);
    gl.bufferData(ARRAY_BUFFER, 4, STREAM_DRAW);
    // The default VAO went to WebGL with the index buffer call, as null, and the buffer bound before never reached
    // WebGL (nothing used it), so there's nothing to unbind.
    expect(calls).toEqual([
      ["drawArrays", TRIANGLE_FAN, 0, 4],
      ["bufferData", ARRAY_BUFFER, 4, STREAM_DRAW],
    ]);
    gl.deleteBuffer(none);
    gl.deleteVertexArray(none);
  });

  it("points an attribute again when its buffer or format changes", () => {
    const { gl, calls } = fakeGl();
    cacheGlState(gl);
    const [pos, other] = [buffer("pos"), buffer("other")];
    gl.bindBuffer(ARRAY_BUFFER, pos);
    gl.vertexAttribPointer(0, 3, FLOAT, false, 0, 0);
    gl.vertexAttribPointer(0, 3, FLOAT, false, 0, 0);
    gl.vertexAttribPointer(0, 2, FLOAT, false, 0, 0);
    gl.vertexAttribPointer(0, 2, FLOAT, true, 0, 0);
    gl.vertexAttribPointer(0, 2, FLOAT, true, 8, 0);
    gl.vertexAttribPointer(0, 2, FLOAT, true, 8, 4);
    gl.bindBuffer(ARRAY_BUFFER, other);
    gl.vertexAttribPointer(0, 2, FLOAT, true, 8, 4);
    const pointers = calls.filter((c) => c[0] === "vertexAttribPointer");
    expect(pointers).toHaveLength(6);
    // WebGL takes the pointer's buffer from the binding: the right one is bound first.
    expect(calls.at(-2)).toEqual(["bindBuffer", ARRAY_BUFFER, other]);
  });

  it("answers the binding queries itself, as the engine set them", () => {
    const { gl, calls } = fakeGl();
    cacheGlState(gl);
    const [a, pos, indices] = [vao("a"), buffer("pos"), buffer("indices")];
    expect(gl.getParameter(VERTEX_ARRAY_BINDING)).toBeNull();
    gl.bindVertexArray(a);
    gl.bindBuffer(ELEMENT_ARRAY_BUFFER, indices);
    gl.bindBuffer(ARRAY_BUFFER, pos);
    expect(gl.getParameter(VERTEX_ARRAY_BINDING)).toBe(a);
    expect(gl.getParameter(ARRAY_BUFFER_BINDING)).toBe(pos);
    expect(gl.getParameter(ELEMENT_ARRAY_BUFFER_BINDING)).toBe(indices);
    // The index buffer belongs to the VAO.
    gl.bindVertexArray(null);
    expect(gl.getParameter(ELEMENT_ARRAY_BUFFER_BINDING)).toBeNull();
    gl.bindVertexArray(a);
    expect(gl.getParameter(ELEMENT_ARRAY_BUFFER_BINDING)).toBe(indices);
    expect(calls.filter((c) => c[0] === "getParameter")).toEqual([]);
    expect(gl.getParameter(MAX_TEXTURE_SIZE)).toBe("from WebGL");
  });

  it("binds the engine's VAO before an index buffer, which belongs to it", () => {
    const { gl, calls } = fakeGl();
    const counts = cacheGlState(gl);
    const [a, indices] = [vao("a"), buffer("indices")];
    gl.bindVertexArray(a);
    gl.bindBuffer(ELEMENT_ARRAY_BUFFER, indices);
    gl.bindBuffer(ELEMENT_ARRAY_BUFFER, indices);
    gl.bufferData(ELEMENT_ARRAY_BUFFER, 64, STREAM_DRAW);
    expect(calls).toEqual([
      ["bindVertexArray", a],
      ["bindBuffer", ELEMENT_ARRAY_BUFFER, indices],
      ["bufferData", ELEMENT_ARRAY_BUFFER, 64, STREAM_DRAW],
    ]);
    expect(counts.skipped).toBe(1);
  });

  it("gives bufferData and bufferSubData the arguments as they came, which pick WebGL's overload", () => {
    const { gl, calls } = fakeGl();
    cacheGlState(gl);
    const data = new Uint8Array(8);
    gl.bufferData(ARRAY_BUFFER, 64, STATIC_DRAW);
    gl.bufferData(ARRAY_BUFFER, data, STATIC_DRAW, 2);
    gl.bufferData(ARRAY_BUFFER, data, STATIC_DRAW, 2, 4);
    gl.bufferSubData(ARRAY_BUFFER, 0, data);
    gl.bufferSubData(ARRAY_BUFFER, 0, data, 1, 3);
    expect(calls.map((c) => c.length - 1)).toEqual([3, 4, 5, 3, 5]);
  });

  it("binds before the calls that read a binding", () => {
    const { gl, calls } = fakeGl();
    cacheGlState(gl);
    const [a, pos] = [vao("a"), buffer("pos")];
    gl.bindVertexArray(a);
    gl.bindBuffer(ARRAY_BUFFER, pos);
    expect(calls).toEqual([]);
    gl.getBufferParameter(ARRAY_BUFFER, 0x8764);
    gl.drawElements(4, 6, 0x1403, 0);
    expect(calls.map((c) => c[0])).toEqual(["bindBuffer", "getBufferParameter", "bindVertexArray", "drawElements"]);
  });

  it("leaves out enabling or disabling an attribute as it already is, in each VAO", () => {
    const { gl, calls } = fakeGl();
    cacheGlState(gl);
    gl.disableVertexAttribArray(0);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(0);
    gl.bindVertexArray(vao("a"));
    gl.enableVertexAttribArray(0);
    gl.disableVertexAttribArray(0);
    gl.disableVertexAttribArray(0);
    expect(calls.map((c) => c[0])).toEqual([
      "enableVertexAttribArray",
      "bindVertexArray",
      "enableVertexAttribArray",
      "disableVertexAttribArray",
    ]);
  });

  it("forgets what a deleted buffer or VAO held", () => {
    const { gl, calls } = fakeGl();
    cacheGlState(gl);
    const [a, pos] = [vao("a"), buffer("pos")];
    gl.bindVertexArray(a);
    gl.bindBuffer(ARRAY_BUFFER, pos);
    gl.vertexAttribPointer(0, 3, FLOAT, false, 0, 0);
    gl.deleteBuffer(pos);
    expect(gl.getParameter(ARRAY_BUFFER_BINDING)).toBeNull();
    // A pointer set again after a deletion reaches WebGL, even with the same arguments.
    gl.bindBuffer(ARRAY_BUFFER, pos);
    calls.length = 0;
    gl.vertexAttribPointer(0, 3, FLOAT, false, 0, 0);
    expect(calls.map((c) => c[0])).toEqual(["bindBuffer", "vertexAttribPointer"]);

    gl.deleteVertexArray(a);
    expect(gl.getParameter(VERTEX_ARRAY_BINDING)).toBeNull();
    calls.length = 0;
    gl.drawArrays(TRIANGLE_FAN, 0, 4);
    // WebGL bound the default VAO itself when the bound one went.
    expect(calls.map((c) => c[0])).toEqual(["drawArrays"]);
  });

  it("points an attribute again after an integer pointer on it", () => {
    const { gl, calls } = fakeGl();
    cacheGlState(gl);
    gl.bindBuffer(ARRAY_BUFFER, buffer("pos"));
    gl.vertexAttribPointer(1, 4, FLOAT, false, 0, 0);
    gl.vertexAttribIPointer(1, 4, 0x1404, 0, 0);
    gl.vertexAttribPointer(1, 4, FLOAT, false, 0, 0);
    expect(calls.filter((c) => c[0].startsWith("vertexAttrib")).map((c) => c[0])).toEqual([
      "vertexAttribPointer",
      "vertexAttribIPointer",
      "vertexAttribPointer",
    ]);
  });

  it("leaves a context without WebGL 2's methods as it is", () => {
    const partial = { bindBuffer: () => undefined, clear: () => undefined };
    const { bindBuffer } = partial;
    expect(cacheGlState(partial as unknown as WebGL2RenderingContext)).toEqual({ skipped: 0, refilled: 0 });
    expect(partial.bindBuffer).toBe(bindBuffer);
  });

  it("renews only the temporary index storage when switching between cached VAOs", () => {
    const { gl, calls } = fakeGl();
    Object.assign(gl, { ELEMENT_ARRAY_BUFFER, ELEMENT_ARRAY_BUFFER_BINDING, DYNAMIC_DRAW: 0x88e8 });
    const canvas = { getContext: (_type: string) => gl };
    keepGlState(canvas);
    renewTemporaryIndexStorage(canvas);
    canvas.getContext("webgl2");
    const temporary = vao("temporary");
    const world = vao("world");
    const indices = new Uint16Array([0, 1, 2]);
    gl.bindVertexArray(temporary);
    gl.bindBuffer(ELEMENT_ARRAY_BUFFER, {});
    gl.bindVertexArray(world);
    gl.bindBuffer(ELEMENT_ARRAY_BUFFER, buffer("world"));
    calls.length = 0;
    gl.bindVertexArray(temporary);
    gl.bufferSubData(ELEMENT_ARRAY_BUFFER, 0, indices);
    gl.bindVertexArray(world);
    gl.bufferSubData(ELEMENT_ARRAY_BUFFER, 0, indices);
    expect(calls).toEqual([
      ["bindVertexArray", temporary],
      ["bufferData", ELEMENT_ARRAY_BUFFER, indices, gl.DYNAMIC_DRAW],
      ["bindVertexArray", world],
      ["bufferSubData", ELEMENT_ARRAY_BUFFER, 0, indices],
    ]);
  });

  it("goes in front of a WebGL 2 context as the canvas makes it, once", () => {
    const { gl } = fakeGl();
    const native = gl.bindVertexArray;
    let made = 0;
    const canvas = {
      getContext: (type: string) => {
        made++;
        return type === "webgl2" ? gl : null;
      },
    };
    keepGlState(canvas);
    expect(canvas.getContext("webgl2")).toBe(gl);
    const cached = gl.bindVertexArray;
    expect(cached).not.toBe(native);
    canvas.getContext("webgl2");
    expect(gl.bindVertexArray).toBe(cached);
    expect(canvas.getContext("2d")).toBeNull();
    expect(made).toBe(3);
  });
});
