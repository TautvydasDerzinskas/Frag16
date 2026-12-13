// GoldSrc BSP (version 30) reading: the WADs, sky and textures a map uses, and the resources its entities name.

export type MapInfo = { wads: string[]; sky: string | null };

const LUMP_ENTITIES = 0;
const LUMP_TEXTURES = 2;

function lump(buf: Uint8Array, index: number): { offset: number; length: number } {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf.length < 4 + 15 * 8) throw new Error("not a BSP file");
  const version = view.getInt32(0, true);
  if (version !== 30) throw new Error(`unsupported BSP version ${version}`);
  const offset = view.getInt32(4 + index * 8, true);
  const length = view.getInt32(8 + index * 8, true);
  if (offset < 0 || length < 0 || offset + length > buf.length) throw new Error("BSP lump out of range");
  return { offset, length };
}

const latin1 = new TextDecoder("latin1");

/** The entity lump as parsed key/value objects, worldspawn first. */
export function readEntities(buf: Uint8Array): Record<string, string>[] {
  const { offset, length } = lump(buf, LUMP_ENTITIES);
  const text = latin1.decode(buf.subarray(offset, offset + length));
  const entities: Record<string, string>[] = [];
  for (const block of text.matchAll(/\{([^{}]*)\}/g)) {
    const entity: Record<string, string> = {};
    for (const [, key, value] of (block[1] ?? "").matchAll(/"([^"]*)"\s*"([^"]*)"/g))
      entity[(key ?? "").toLowerCase()] = value ?? "";
    entities.push(entity);
  }
  return entities;
}

export function readMapInfo(buf: Uint8Array): MapInfo {
  const world = readEntities(buf)[0] ?? {};
  const wads = (world.wad ?? "")
    .split(";")
    .map((p) => (p.trim().split(/[\\/]/).pop() ?? "").toLowerCase())
    .filter((n) => n.endsWith(".wad"));
  return { wads: [...new Set(wads)], sky: world.skyname?.toLowerCase() || null };
}

/** Names of textures the map expects to find in external WADs (miptex entries with no pixel data), lower case. */
export function externalTextures(buf: Uint8Array): string[] {
  const { offset } = lump(buf, LUMP_TEXTURES);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const count = view.getInt32(offset, true);
  const names = new Set<string>();
  for (let i = 0; i < count; i++) {
    const rel = view.getInt32(offset + 4 + i * 4, true);
    if (rel < 0) continue;
    const mip = offset + rel;
    const name = latin1
      .decode(buf.subarray(mip, mip + 16))
      .replace(/\0.*$/s, "")
      .toLowerCase();
    const firstMipOffset = view.getUint32(mip + 24, true);
    if (firstMipOffset === 0 && name) names.add(name);
  }
  return [...names];
}

/**
 * Game-relative paths of models, sprites and sounds the map's entities name (for example an ambient_generic's
 * sound or an env_sprite's model), such as `models/props/crate.mdl` or `sound/ambience/wind.wav`.
 * Inline brush models (`*12`) are skipped.
 */
export function entityResources(buf: Uint8Array): string[] {
  const out = new Set<string>();
  for (const entity of readEntities(buf)) {
    for (const value of Object.values(entity)) {
      const v = value.trim().replace(/\\/g, "/").toLowerCase();
      if (v.startsWith("*") || v.includes("..")) continue;
      if (/^[a-z0-9_\-/.!+ ]+\.(mdl|spr)$/.test(v)) out.add(v);
      else if (/^[a-z0-9_\-/.!+ ]+\.wav$/.test(v)) out.add("sound/" + v.replace(/^[!*#@^]+/, ""));
    }
  }
  return [...out].sort();
}
