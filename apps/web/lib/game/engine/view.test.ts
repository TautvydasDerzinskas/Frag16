import { describe, expect, it } from "vitest";
import { readView } from "./view";

describe("the camera", () => {
  it("reads the view's origin and its yaw from the client's two vectors", () => {
    const memory = new Uint8Array(64);
    const view = new DataView(memory.buffer);
    // v_origin at 8, v_angles (pitch, yaw, roll) at 32.
    [-1024.5, 316, 64.25].forEach((v, i) => view.setFloat32(8 + i * 4, v, true));
    [12, 270, 0].forEach((v, i) => view.setFloat32(32 + i * 4, v, true));
    expect(readView(memory, 8, 32)).toEqual({ x: -1024.5, y: 316, z: 64.25, yaw: 270 });
  });
});
