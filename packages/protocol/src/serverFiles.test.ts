// The server's list of its own files (apps/server client-files.ts) against the contract the game client reads.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createClientFiles, FILES_PATH } from "../../../apps/server/src/main/client-files";
import { SERVER_FILES_PATH, ServerFiles } from "./content";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function folder(files: string[]): string {
  const root = mkdtempSync(join(tmpdir(), "frag16-server-files-"));
  roots.push(root);
  for (const name of files) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), name);
  }
  return root;
}

describe("a server's own files", () => {
  it("are listed at the path the client asks for", () => {
    expect(FILES_PATH).toBe(SERVER_FILES_PATH);
  });

  it("read as the contract says, with the pack's stamp", async () => {
    const root = folder(["sound/misc/ultimate.wav", "maps/zm_test.bsp", "zm_test.wad"]);
    const pack = folder([]);
    writeFileSync(join(pack, ".frag16-maps"), "b".repeat(64));
    const listing = await createClientFiles(root, () => pack)();
    const parsed = ServerFiles.parse(JSON.parse(JSON.stringify(listing)));
    expect(parsed.pack).toBe("b".repeat(64));
    expect(parsed.files.map((f) => f.path)).toEqual(["maps/zm_test.bsp", "sound/misc/ultimate.wav", "zm_test.wad"]);
  });

  it("leave out a file whose name the client can't write, and keep the rest", () => {
    const sha256 = "c".repeat(64);
    const parsed = ServerFiles.parse({
      version: 1,
      pack: null,
      files: [
        { path: "sound/ok.wav", size: 3, sha256 },
        { path: "sound/it's.wav", size: 3, sha256 },
        { path: "../server.cfg", size: 3, sha256 },
        { path: "sound/.hidden.wav", size: 3, sha256 },
        { path: "sound/big.wav", size: -1, sha256 },
        "not a file",
      ],
    });
    expect(parsed.files).toEqual([{ path: "sound/ok.wav", size: 3, sha256 }]);
  });

  it("refuse a listing that isn't one", () => {
    expect(ServerFiles.safeParse({ version: 2, pack: null, files: [] }).success).toBe(false);
    expect(ServerFiles.safeParse({ version: 1, pack: "nope", files: [] }).success).toBe(false);
    expect(
      ServerFiles.safeParse({ version: 1, pack: null, files: Array.from({ length: 4001 }, () => null) }).success,
    ).toBe(false);
  });
});
