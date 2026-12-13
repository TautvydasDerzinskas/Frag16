// Tests' game files: minimal BSPs and WADs built in memory.

/** A minimal BSP v30: an entity lump and a texture lump with the given miptex names (pixel data or external). */
export function bsp(entities: string, textures: { name: string; embedded?: boolean }[]): Uint8Array {
  const enc = new TextEncoder();
  const ents = enc.encode(entities);
  const header = 4 + 15 * 8;
  const texCount = textures.length;
  const texDir = 4 + texCount * 4;
  const mipSize = 40;
  const texLump = new Uint8Array(texDir + texCount * mipSize);
  const tv = new DataView(texLump.buffer);
  tv.setInt32(0, texCount, true);
  textures.forEach((t, i) => {
    const at = texDir + i * mipSize;
    tv.setInt32(4 + i * 4, at, true);
    texLump.set(enc.encode(t.name).subarray(0, 15), at);
    tv.setUint32(at + 24, t.embedded ? 40 : 0, true);
  });
  const out = new Uint8Array(header + ents.length + texLump.length);
  const v = new DataView(out.buffer);
  v.setInt32(0, 30, true);
  v.setInt32(4, header, true);
  v.setInt32(8, ents.length, true);
  v.setInt32(4 + 2 * 8, header + ents.length, true);
  v.setInt32(8 + 2 * 8, texLump.length, true);
  out.set(ents, header);
  out.set(texLump, header + ents.length);
  return out;
}

/** A WAD3 with one lump per name; each lump's bytes are its index repeated. */
export function wad(names: string[]): Uint8Array {
  const size = 8;
  const out = new Uint8Array(12 + names.length * size + names.length * 32);
  const v = new DataView(out.buffer);
  out.set([0x57, 0x41, 0x44, 0x33]);
  v.setInt32(4, names.length, true);
  v.setInt32(8, 12 + names.length * size, true);
  names.forEach((name, i) => {
    out.fill(i + 1, 12 + i * size, 12 + (i + 1) * size);
    const entry = 12 + names.length * size + i * 32;
    v.setInt32(entry, 12 + i * size, true);
    v.setInt32(entry + 4, size, true);
    v.setInt32(entry + 8, size, true);
    v.setUint8(entry + 12, 0x43);
    out.set(new TextEncoder().encode(name), entry + 16);
  });
  return out;
}
