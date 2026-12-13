import { mkdirSync, mkdtempSync, readlinkSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { linkGameData, validGameData } from "./game-data.ts";

let dir: string;
const gameData = (name: string): string => {
  const root = join(dir, name);
  mkdirSync(join(root, "valve"), { recursive: true });
  mkdirSync(join(root, "cstrike"), { recursive: true });
  writeFileSync(join(root, "valve", "gfx.wad"), "");
  writeFileSync(join(root, "cstrike", "liblist.gam"), "");
  return root;
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "outpost-setup-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("linkGameData", () => {
  it("links the first valid candidate when nothing is there", () => {
    const target = join(dir, "server-data");
    const game = gameData("Half-Life");
    expect(linkGameData(target, [undefined, join(dir, "missing"), game])).toEqual({ status: "linked", found: game });
    expect(validGameData(target)).toBe(true);
  });

  it("replaces a link whose game folder has moved", () => {
    const target = join(dir, "server-data");
    const old = gameData("Half-Life");
    symlinkSync(old, target, "junction");
    const moved = join(dir, "Moved");
    renameSync(old, moved);
    expect(linkGameData(target, [moved])).toEqual({ status: "relinked", found: moved });
    expect(readlinkSync(target)).toBe(moved);
    expect(validGameData(target)).toBe(true);
  });

  it("keeps a valid link and leaves a real folder alone", () => {
    const target = join(dir, "server-data");
    const game = gameData("Half-Life");
    symlinkSync(game, target, "junction");
    expect(linkGameData(target, [gameData("Other")])).toEqual({ status: "using", source: game });

    const folder = join(dir, "real");
    mkdirSync(folder);
    writeFileSync(join(folder, "keep.txt"), "x");
    expect(linkGameData(folder, [game])).toEqual({ status: "blocked", found: game });
    expect(readlinkSync.bind(null, folder)).toThrow();
  });

  it("moves a working link to the folder the user chose", () => {
    const target = join(dir, "server-data");
    const old = gameData("Half-Life");
    symlinkSync(old, target, "junction");
    const chosen = gameData("Chosen");
    expect(linkGameData(target, [old], chosen)).toEqual({ status: "relinked", found: chosen });
    expect(readlinkSync(target)).toBe(chosen);
    expect(linkGameData(target, [old], chosen)).toEqual({ status: "using", source: chosen });
  });

  it("still leaves a real folder alone when the user chose another", () => {
    const folder = gameData("real");
    expect(linkGameData(folder, [], gameData("Chosen"))).toEqual({ status: "using", source: folder });
    expect(readlinkSync.bind(null, folder)).toThrow();
  });

  it("falls back to the candidates when the chosen folder has no game data", () => {
    const target = join(dir, "server-data");
    const game = gameData("Half-Life");
    expect(linkGameData(target, [game], join(dir, "empty"))).toEqual({ status: "linked", found: game });
  });

  it("reports when no candidate holds game data", () => {
    expect(linkGameData(join(dir, "server-data"), [join(dir, "nothing")])).toEqual({ status: "missing" });
  });
});
