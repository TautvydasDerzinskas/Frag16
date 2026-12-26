import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { writeConfig } from "../../../apps/server/src/games/cs16/launch.ts";
import { build } from "../../../apps/server/src/main/runtime.ts";
import { defaultBots, defaultRules } from "../../../apps/server/src/games/cs16/options.ts";
import { plainLaunch } from "./plain.js";

let engine: string;
afterEach(() => rmSync(engine, { recursive: true, force: true }));

describe("plainLaunch", () => {
  it("names the server and sets its rules as Frag16 Server's launch plan does", () => {
    engine = mkdtempSync(join(tmpdir(), "frag16-plain-"));
    mkdirSync(join(engine, "cstrike"));
    const rules = { ...defaultRules(), friendlyFire: true };
    const bots = defaultBots();
    const launch = plainLaunch(
      { engine, gameDir: "/games/hl", port: 27116, map: "de_inferno", name: "Local test", rules, bots, slots: 12 },
      writeConfig,
      () => [],
    );
    const config = readFileSync(join(engine, "cstrike", "server.cfg"), "utf8");
    expect(config).toContain('hostname "Local test"');
    expect(config).toContain("mp_friendlyfire 1");
    expect(config).toMatch(/^sv_lan 1$/m);
    expect(config).toMatch(/^public 0$/m);
    // Browser players all come through the bridge from 127.0.0.1, so any number may join together.
    expect(config).toMatch(/^sv_connect_max_per_ip 0$/m);
    expect(launch.args).toEqual(
      expect.arrayContaining(["-port", "27116", "-rodir", "/games/hl", "+maxplayers", "12", "+map", "de_inferno"]),
    );
    // The engine's program on this system (xash on Linux), which finds its libraries in the engine folder.
    expect(launch.file).toBe(join(engine, build?.[2] ?? ""));
    // oxlint-disable-next-line vitest/no-conditional-expect -- only Linux finds libraries through LD_LIBRARY_PATH
    if (process.platform === "linux") expect(launch.options.env.LD_LIBRARY_PATH).toBe(engine);
  });

  // BOTS=6 npm run dev:server without the AMX Mod X build installed YaPB, then started the server without it.
  it("loads YaPB without Metamod, with the bot settings asked for", () => {
    engine = mkdtempSync(join(tmpdir(), "frag16-plain-"));
    mkdirSync(join(engine, "cstrike"));
    const bots = { ...defaultBots(), enabled: true, fill: 6 };
    const calls: [string, unknown, boolean][] = [];
    const launch = plainLaunch(
      {
        engine,
        gameDir: "/games/hl",
        port: 27116,
        map: "de_inferno",
        name: "Local test",
        rules: defaultRules(),
        bots,
        slots: 12,
      },
      writeConfig,
      (root, settings, metamod) => {
        calls.push([root, settings.bots, metamod]);
        return ["-dll", "dlls/yapb.so"];
      },
    );
    expect(calls).toEqual([[engine, bots, false]]);
    expect(launch.args.slice(0, 3)).toEqual(["-dll", "dlls/yapb.so", "-dedicated"]);
  });
});
