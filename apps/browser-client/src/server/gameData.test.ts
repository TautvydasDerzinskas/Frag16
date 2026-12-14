import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareGameData, progressLine } from "./gameData";

let game: string;
beforeEach(() => (game = mkdtempSync(join(tmpdir(), "frag16-play-game-"))));
afterEach(() => rmSync(game, { recursive: true, force: true }));

describe("the game data", () => {
  it("is used where it is", async () => {
    for (const file of ["valve/gfx.wad", "cstrike/liblist.gam"]) {
      mkdirSync(join(game, file, ".."), { recursive: true });
      writeFileSync(join(game, file), "");
    }
    const download = vi.fn();
    await prepareGameData({ game, steamcmd: "/opt/steamcmd/steamcmd.sh", log: () => {}, download });
    expect(download).not.toHaveBeenCalled();
  });

  it("is downloaded with SteamCMD into the volume on the first start", async () => {
    const download = vi.fn(async () => {});
    await prepareGameData({ game, steamcmd: "/opt/steamcmd/steamcmd.sh", log: () => {}, download });
    expect(download).toHaveBeenCalledWith(
      ["/opt/steamcmd/steamcmd.sh"],
      game,
      expect.any(Function),
      expect.any(AbortSignal),
      expect.any(Function),
    );
  });

  it("says what to do without SteamCMD", async () => {
    await expect(prepareGameData({ game, steamcmd: undefined, log: () => {} })).rejects.toThrow(/Mount a folder/);
    expect(progressLine({ stage: "downloading", done: 300, total: 600 })).toBe("Steam: downloading, 50%");
  });
});
