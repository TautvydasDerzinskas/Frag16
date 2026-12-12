// Minimal GoldSrc BSP (v30) reader: just enough to find which WAD files and sky a map uses.
// The pack builder (packages/content) will grow this into texture extraction.

export type MapInfo = { wads: string[]; sky: string | null };

const LUMP_ENTITIES = 0;
const LUMP_TEXTURES = 2;

export function readMapInfo(buf: Buffer): MapInfo {
  if (buf.length < 4 + 15 * 8) throw new Error("not a BSP file");
  const version = buf.readInt32LE(0);
  if (version !== 30) throw new Error(`unsupported BSP version ${version}`);
  const lump = (i: number) => ({ offset: buf.readInt32LE(4 + i * 8), length: buf.readInt32LE(8 + i * 8) });
  const ents = lump(LUMP_ENTITIES);
  const text = buf.toString("latin1", ents.offset, ents.offset + ents.length);
  const world = text.slice(text.indexOf("{"), text.indexOf("}") + 1);
  const key = (k: string) => new RegExp(`"${k}"\\s+"([^"]*)"`, "i").exec(world)?.[1] ?? null;
  const wads = (key("wad") ?? "")
    .split(";")
    .map((p) => p.trim().split(/[\\/]/).pop()!.toLowerCase())
    .filter((n) => n.endsWith(".wad"));
  return { wads: [...new Set(wads)], sky: key("skyname")?.toLowerCase() || null };
}

/** Names of textures the map expects to find in external WADs (miptex entries with no pixel data). */
export function externalTextures(buf: Buffer): string[] {
  const off = buf.readInt32LE(4 + LUMP_TEXTURES * 8);
  const count = buf.readInt32LE(off);
  const names: string[] = [];
  for (let i = 0; i < count; i++) {
    const rel = buf.readInt32LE(off + 4 + i * 4);
    if (rel < 0) continue;
    const mip = off + rel;
    const name = buf.toString("latin1", mip, mip + 16).replace(/\0.*$/s, "").toLowerCase();
    const firstMipOffset = buf.readUInt32LE(mip + 24);
    if (firstMipOffset === 0 && name) names.push(name);
  }
  return names;
}
