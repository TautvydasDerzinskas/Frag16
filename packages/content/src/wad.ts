// WAD3 texture archives: read the directory and write a copy with only the textures a map uses.

/** `name` is lower case for matching; `entry` is where the lump's directory entry starts (its original name bytes). */
export type WadLump = {
  name: string;
  entry: number;
  offset: number;
  diskSize: number;
  size: number;
  type: number;
  compression: number;
};

const HEADER = 12;
const ENTRY = 32;
const latin1 = new TextDecoder("latin1");

export function readWad(buf: Uint8Array): WadLump[] {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf.length < HEADER || latin1.decode(buf.subarray(0, 4)) !== "WAD3") throw new Error("not a WAD3 file");
  const count = view.getInt32(4, true);
  const table = view.getInt32(8, true);
  if (count < 0 || table < HEADER || table + count * ENTRY > buf.length) throw new Error("WAD directory out of range");
  const lumps: WadLump[] = [];
  for (let i = 0; i < count; i++) {
    const at = table + i * ENTRY;
    const lumpData = {
      entry: at,
      offset: view.getInt32(at, true),
      diskSize: view.getInt32(at + 4, true),
      size: view.getInt32(at + 8, true),
      type: view.getUint8(at + 12),
      compression: view.getUint8(at + 13),
      name: latin1
        .decode(buf.subarray(at + 16, at + 32))
        .replace(/\0.*$/s, "")
        .toLowerCase(),
    };
    if (lumpData.offset < 0 || lumpData.diskSize < 0 || lumpData.offset + lumpData.diskSize > buf.length)
      throw new Error(`WAD lump ${lumpData.name} out of range`);
    lumps.push(lumpData);
  }
  return lumps;
}

/**
 * Animated (`+0name` … `+9name`, `+aname` … `+jname`) and random-tiling (`-0name` …) textures load their whole
 * family at run time, so asking for one frame keeps all of them.
 */
function wanted(names: Iterable<string>): (name: string) => boolean {
  const exact = new Set<string>();
  const families = new Set<string>();
  for (const raw of names) {
    const name = raw.toLowerCase();
    exact.add(name);
    if (/^[+-][0-9a-j]./.test(name)) families.add(name[0] + name.slice(2));
  }
  return (name) => exact.has(name) || (/^[+-][0-9a-j]./.test(name) && families.has(name[0] + name.slice(2)));
}

/** A new WAD3 holding only the named textures (and their animation families). Returns the bytes and what it kept. */
export function trimWad(buf: Uint8Array, names: Iterable<string>): { data: Uint8Array; kept: string[] } {
  const keep = wanted(names);
  const lumps = readWad(buf).filter((l) => keep(l.name));
  const dataSize = lumps.reduce((n, l) => n + l.diskSize, 0);
  const out = new Uint8Array(HEADER + dataSize + lumps.length * ENTRY);
  const view = new DataView(out.buffer);
  out.set([0x57, 0x41, 0x44, 0x33]); // "WAD3"
  view.setInt32(4, lumps.length, true);
  view.setInt32(8, HEADER + dataSize, true);
  let at = HEADER;
  lumps.forEach((l, i) => {
    out.set(buf.subarray(l.offset, l.offset + l.diskSize), at);
    const entry = HEADER + dataSize + i * ENTRY;
    view.setInt32(entry, at, true);
    view.setInt32(entry + 4, l.diskSize, true);
    view.setInt32(entry + 8, l.size, true);
    view.setUint8(entry + 12, l.type);
    view.setUint8(entry + 13, l.compression);
    out.set(buf.subarray(l.entry + 16, l.entry + 32), entry + 16);
    at += l.diskSize;
  });
  return { data: out, kept: lumps.map((l) => l.name) };
}
