import { describe, expect, it } from "vitest";
import { forceAntialias, overridePixelRatio } from "./display";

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

  it("makes WebGL contexts multisampled or not, whatever their creator asks", () => {
    const asked: [string, object | undefined][] = [];
    const canvas = {
      getContext: (type: string, attributes?: object) => {
        asked.push([type, attributes]);
        return null;
      },
    };
    forceAntialias(canvas, false);
    canvas.getContext("webgl2", { antialias: true, alpha: false });
    canvas.getContext("2d", { alpha: true });
    expect(asked).toEqual([
      ["webgl2", { antialias: false, alpha: false }],
      ["2d", { alpha: true }],
    ]);
  });
});
