import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { writeConfig } from "../../../apps/outpost/src/main/launch.ts";
import { defaultRules } from "../../../apps/outpost/src/shared/game.ts";
import { plainLaunch } from "./plain.js";

let engine: string;
afterEach(() => rmSync(engine, { recursive: true, force: true }));

describe("plainLaunch", () => {
  it("names the server and sets its rules as Outpost's launch plan does", () => {
    engine = mkdtempSync(join(tmpdir(), "outpost-plain-"));
    mkdirSync(join(engine, "cstrike"));
    const rules = { ...defaultRules(), friendlyFire: true };
    const launch = plainLaunch({ engine, gameDir: "/games/hl", port: 27116, map: "de_inferno", name: "Local test", rules }, writeConfig);
    const config = readFileSync(join(engine, "cstrike", "server.cfg"), "utf8");
    expect(config).toContain('hostname "Local test"');
    expect(config).toContain("mp_friendlyfire 1");
    expect(launch.args).toEqual(expect.arrayContaining(["-port", "27116", "-rodir", "/games/hl", "+map", "de_inferno"]));
  });
});
