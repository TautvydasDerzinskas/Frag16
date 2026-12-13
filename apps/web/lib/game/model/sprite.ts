// The game's sprites (.spr, "IDSP" version 2) and its list of HUD pictures (sprites/hud.txt), so our screens can draw
// the game's own HUD pictures, such as the kill feed's weapons. Pure, so it is tested without the game's files.
import type { Picture } from "./picture";

/** How a sprite's palette indexes become colour: by brightness (normal, additive), as alpha, or 255 as a hole. */
export const SPRITE_FORMAT = { normal: 0, additive: 1, indexAlpha: 2, alphaTest: 3 } as const;

export type Sprite = {
  format: number;
  palette: Uint8Array;
  frame: { width: number; height: number; pixels: Uint8Array };
};

/** Where a HUD picture is: which sprite (by name, without .spr) and the rectangle of its first frame. */
export type HudRect = { sprite: string; x: number; y: number; width: number; height: number };

/** A sprite's palette and first frame. Throws on anything but a Half-Life sprite whose first frame is a single one. */
export function parseSprite(bytes: Uint8Array): Sprite {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 42 || String.fromCharCode(...bytes.subarray(0, 4)) !== "IDSP" || view.getInt32(4, true) !== 2) {
    throw new Error("Not a Half-Life sprite.");
  }
  const colours = view.getInt16(40, true);
  if (view.getInt32(28, true) < 1 || colours < 1 || colours > 256)
    throw new Error("A sprite without frames or colours.");
  const frameAt = 42 + colours * 3;
  if (frameAt + 20 > bytes.length) throw new Error("A sprite that ends in its palette.");
  if (view.getInt32(frameAt, true) !== 0) throw new Error("A sprite whose first frame is a group.");
  const width = view.getInt32(frameAt + 12, true);
  const height = view.getInt32(frameAt + 16, true);
  const pixelsAt = frameAt + 20;
  if (width < 1 || height < 1 || pixelsAt + width * height > bytes.length)
    throw new Error("A sprite frame past the end of its file.");
  return {
    format: view.getInt32(12, true),
    palette: bytes.subarray(42, frameAt),
    frame: { width, height, pixels: bytes.subarray(pixelsAt, pixelsAt + width * height) },
  };
}

/** The HUD pictures sprites/hud.txt lists for one screen size (the game picks 640 above 640 pixels wide), by name. */
export function parseHudList(text: string, resolution = 640): ReadonlyMap<string, HudRect> {
  const list = new Map<string, HudRect>();
  for (const line of text.split(/\r?\n/)) {
    const [name, size, sprite, ...rest] = line.trim().split(/\s+/);
    if (!name || !sprite || rest.length < 4 || Number(size) !== resolution || !/^[\w-]{1,64}$/.test(sprite)) continue;
    const [x, y, width, height] = rest.slice(0, 4).map(Number) as [number, number, number, number];
    if (![x, y, width, height].every((n) => Number.isInteger(n) && n >= 0) || width === 0 || height === 0) continue;
    list.set(name, { sprite, x, y, width, height });
  }
  return list;
}

/**
 * The part of a sprite's first frame `rect` names, in white, each pixel as opaque as the sprite shows it: by its
 * brightness for the HUD's additive sprites. Throws when the rectangle runs past the frame.
 */
export function spriteMask(sprite: Sprite, rect: Omit<HudRect, "sprite">): Picture {
  const { frame, palette, format } = sprite;
  if (rect.x + rect.width > frame.width || rect.y + rect.height > frame.height)
    throw new Error("A HUD picture past its sprite's edge.");
  const data = new Uint8ClampedArray(rect.width * rect.height * 4);
  for (let y = 0; y < rect.height; y++) {
    for (let x = 0; x < rect.width; x++) {
      const index = frame.pixels[(rect.y + y) * frame.width + rect.x + x]!;
      const alpha =
        format === SPRITE_FORMAT.indexAlpha
          ? index
          : format === SPRITE_FORMAT.alphaTest
            ? index === 255
              ? 0
              : 255
            : Math.max(palette[index * 3] ?? 0, palette[index * 3 + 1] ?? 0, palette[index * 3 + 2] ?? 0);
      data.set([255, 255, 255, alpha], (y * rect.width + x) * 4);
    }
  }
  return { width: rect.width, height: rect.height, data };
}
