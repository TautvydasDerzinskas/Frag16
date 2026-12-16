import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { bsp } from "../../../../packages/content/src/fixtures";
import { createDirectContent } from "./direct";
it("serves only the running map and public files, without local configs or executable modules", () => {
  const dir = mkdtempSync(join(tmpdir(), "direct-play-"));
  try {
    const port = 27015;
    const status = {
      name: "Test",
      port,
      players: 1,
      bots: 0,
      slots: 8,
      map: "de_test",
      amxx: true,
      version: "1",
      mode: "classic" as const,
    };
    writeFileSync(join(dir, "base-files.txt"), "cstrike/config.cfg\ncstrike/liblist.gam\n");
    mkdirSync(join(dir, "cstrike/maps"), { recursive: true });
    writeFileSync(join(dir, "cstrike/maps/de_test.bsp"), bsp("{}", []));
    writeFileSync(join(dir, "cstrike/config.cfg"), "private");
    writeFileSync(join(dir, "cstrike/liblist.gam"), "public");
    let online = true;
    const page = createDirectContent({
      dir,
      game: dir,
      server: join(dir, "server"),
      running: () => (online ? status : null),
    });
    const get = (path: string, map = "de_test") => page(path, new URLSearchParams({ map }));
    expect(get("server.json")).toEqual({ kind: "json", body: status });
    expect(get("content/manifest.json", "de_other").kind).toBe("missing");
    expect(JSON.stringify(get("content/manifest.json"))).toContain("de_test.bsp");
    expect(get("content/files/cstrike/liblist.gam").kind).toBe("file");
    for (const path of [
      "content/files/cstrike/config.cfg",
      "content/engine/xash.wasm",
      "content/custom/cstrike/config.cfg",
      "admin",
    ])
      expect(get(path).kind).toBe("missing");
    online = false;
    expect(get("server.json").kind).toBe("missing");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
