import { describe, expect, it, vi } from "vitest";
import { mapOfOpen, type OpeningFS, watchMapLoads } from "./mapLoads";

/** Emscripten's open() flags: O_RDONLY, O_RDWR, and O_WRONLY | O_CREAT | O_TRUNC, as FS.writeFile opens with. */
const READ = 0;
const READ_WRITE = 2;
const WRITE = 577;

describe("the map a file the engine opens is", () => {
  it("is the BSP's name, in any game folder, opened to read", () => {
    expect(mapOfOpen("/rodir/cstrike/maps/de_dust2_extra.bsp", READ)).toBe("de_dust2_extra");
    expect(mapOfOpen("cstrike/maps/de_dust2.bsp", READ)).toBe("de_dust2");
    expect(mapOfOpen("cstrike_downloads/maps/fy_snow.bsp", "r")).toBe("fy_snow");
    expect(mapOfOpen("maps/cs_office.bsp", READ)).toBe("cs_office");
  });

  it("is in lower case, as the engine finds a file whatever the case of its name", () => {
    expect(mapOfOpen("/rodir/cstrike/maps/De_Dust2_Extra.BSP", READ)).toBe("de_dust2_extra");
  });

  it("isn't one when the file is written, as the page and the engine's downloads do", () => {
    expect(mapOfOpen("/rodir/cstrike/maps/de_dust2.bsp", WRITE)).toBeUndefined();
    expect(mapOfOpen("/rodir/cstrike/maps/de_dust2.bsp", READ_WRITE)).toBeUndefined();
    expect(mapOfOpen("/rodir/cstrike/maps/de_dust2.bsp", "w")).toBeUndefined();
  });

  it("isn't one for any other file", () => {
    expect(mapOfOpen("/rodir/cstrike/maps/de_dust2.res", READ)).toBeUndefined();
    expect(mapOfOpen("/rodir/cstrike/maps/de_dust2.bsp.ztmp", READ)).toBeUndefined();
    expect(mapOfOpen("/rodir/cstrike/models/de_dust2.bsp", READ)).toBeUndefined();
    expect(mapOfOpen("/rodir/cstrike/maps.lst", READ)).toBeUndefined();
    expect(mapOfOpen(undefined, READ)).toBeUndefined();
  });
});

describe("watching the maps the engine opens", () => {
  /** A file system whose open() hands back a stream for each file it holds, and throws for any other. */
  function files(...held: string[]): OpeningFS & { opened: string[] } {
    const opened: string[] = [];
    return {
      opened,
      open(path) {
        if (!held.includes(path)) throw new Error(`ENOENT: ${path}`);
        opened.push(path);
        return { path };
      },
    };
  }
  const DUST2 = "/rodir/cstrike/maps/de_dust2.bsp";
  const EXTRA = "/rodir/cstrike/maps/de_dust2_extra.bsp";

  it("reports each map opened to read, as it opens, and hands the engine its file", () => {
    const fs = files(DUST2, EXTRA);
    const onOpen = vi.fn();
    watchMapLoads(fs, onOpen);
    expect(fs.open(EXTRA, READ)).toEqual({ path: EXTRA });
    expect(onOpen.mock.calls).toEqual([["de_dust2_extra"]]);
    // The engine opens a map more than once as it loads it; and maps it only lists, which its user tells apart.
    fs.open(EXTRA, READ);
    fs.open(DUST2, READ);
    expect(onOpen.mock.calls).toEqual([["de_dust2_extra"], ["de_dust2_extra"], ["de_dust2"]]);
    expect(fs.opened).toEqual([EXTRA, EXTRA, DUST2]);
  });

  it("leaves out maps written and files that aren't maps", () => {
    const fs = files(DUST2, "/rodir/cstrike/sound/radio/go.wav");
    const onOpen = vi.fn();
    watchMapLoads(fs, onOpen);
    fs.open(DUST2, WRITE);
    fs.open("/rodir/cstrike/sound/radio/go.wav", READ);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("throws as before for a map that isn't there, and doesn't report it", () => {
    const fs = files();
    const onOpen = vi.fn();
    watchMapLoads(fs, onOpen);
    expect(() => fs.open(EXTRA, READ)).toThrow("ENOENT");
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("puts the file system's own open() back when it stops", () => {
    const fs = files(DUST2);
    const open = fs.open;
    const onOpen = vi.fn();
    const stop = watchMapLoads(fs, onOpen);
    expect(fs.open).not.toBe(open);
    stop();
    expect(fs.open).toBe(open);
    fs.open(DUST2, READ);
    expect(onOpen).not.toHaveBeenCalled();
  });
});
