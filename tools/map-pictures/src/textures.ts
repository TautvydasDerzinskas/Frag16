// The textures a map's faces show: the ones the map carries, then the rest from its WADs.
import { readWad } from "@frag16/content";
import { textureNames } from "./level";

/** A miptex's full-size image: palette indices, and its 256-colour RGB palette. */
export type Texture = { width: number; height: number; pixels: Uint8Array; palette: Uint8Array };

/** The WAD3 lump type of a miptex. */
const MIPTEX = 0x43;

/** A miptex at `at` in `buf`, or undefined for one without pixels (kept in a WAD) or one that doesn't fit. */
export function readMiptex(buf: Uint8Array, at: number): Texture | undefined {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (at < 0 || at + 40 > buf.length) return undefined;
  const width = view.getUint32(at + 16, true);
  const height = view.getUint32(at + 20, true);
  const mip0 = view.getUint32(at + 24, true);
  const mip3 = view.getUint32(at + 36, true);
  if (!mip0 || !width || !height || width > 4096 || height > 4096) return undefined;
  // The palette follows the smallest mip level and its 2-byte colour count.
  const palette = at + mip3 + (width >> 3) * (height >> 3) + 2;
  if (at + mip0 + width * height > buf.length || palette + 768 > buf.length) return undefined;
  return {
    width,
    height,
    pixels: buf.subarray(at + mip0, at + mip0 + width * height),
    palette: buf.subarray(palette, palette + 768),
  };
}

/** The textures the map carries itself, by lower-case name. */
export function embeddedTextures(bsp: Uint8Array): Map<string, Texture> {
  const view = new DataView(bsp.buffer, bsp.byteOffset, bsp.byteLength);
  const offset = view.getInt32(4 + 2 * 8, true);
  const textures = new Map<string, Texture>();
  textureNames(bsp).forEach((name, i) => {
    const rel = view.getInt32(offset + 4 + i * 4, true);
    const texture = name && rel >= 0 ? readMiptex(bsp, offset + rel) : undefined;
    if (texture) textures.set(name, texture);
  });
  return textures;
}

/** The named textures a WAD holds, by lower-case name. */
export function wadTextures(wad: Uint8Array, names: ReadonlySet<string>): Map<string, Texture> {
  const textures = new Map<string, Texture>();
  for (const lump of readWad(wad)) {
    if (lump.type !== MIPTEX || lump.compression !== 0 || !names.has(lump.name)) continue;
    const texture = readMiptex(wad, lump.offset);
    if (texture) textures.set(lump.name, texture);
  }
  return textures;
}

/**
 * The named textures: the map's own first, then each WAD in turn for what's still missing. `wads` are the WADs'
 * bytes, in the order to search. Returns the textures and the names found nowhere.
 */
export function loadTextures(
  bsp: Uint8Array,
  names: Iterable<string>,
  wads: Iterable<Uint8Array>,
): { textures: Map<string, Texture>; missing: string[] } {
  const textures = embeddedTextures(bsp);
  const missing = new Set([...names].filter((name) => !textures.has(name)));
  for (const wad of wads) {
    if (!missing.size) break;
    for (const [name, texture] of wadTextures(wad, missing)) {
      textures.set(name, texture);
      missing.delete(name);
    }
  }
  return { textures, missing: [...missing] };
}
