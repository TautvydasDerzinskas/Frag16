import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { plainLaunch } from "./plain.js";

const outpost = createRequire(resolve(import.meta.dirname, "../../../apps/outpost/package.json"));
const { writeConfig } = outpost("./src/launch.js") as { writeConfig: (root: string, name: string) => void };

let engine: string;
afterEach(() => rmSync(engine, { recursive: true, force: true }));

describe("plainLaunch", () => {
  it("names the server as Outpost's launch plan does", () => {
    engine = mkdtempSync(join(tmpdir(), "outpost-plain-"));
    mkdirSync(join(engine, "cstrike"));
    const launch = plainLaunch({ engine, gameDir: "/games/hl", port: 27116, map: "de_inferno", name: "Local test" }, writeConfig);
    expect(readFileSync(join(engine, "cstrike", "server.cfg"), "utf8")).toContain('hostname "Local test"');
    expect(launch.args).toEqual(expect.arrayContaining(["-port", "27116", "-rodir", "/games/hl", "+map", "de_inferno"]));
  });
});
