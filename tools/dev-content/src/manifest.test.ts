import { describe, expect, it } from "vitest";
import { enabledPlugins } from "./manifest";

describe("enabledPlugins", () => {
  it("turns on the plugins plugins.ini names and modes with a plugin list of their own", () => {
    const configs = [
      "plugins.ini",
      "plugins-zombie_plague.ini",
      "modules.ini",
      "zombieplague.cfg",
      "zp_extraitems.ini",
    ];
    expect([...enabledPlugins("ultimate_sounds.amxx\r\nstatsx.amxx\n\n", configs)]).toEqual([
      "ultimate_sounds",
      "statsx",
      "zombie_plague",
    ]);
    expect([...enabledPlugins("war3ft.amxx", ["plugins.ini", "modules.ini"])]).toEqual(["war3ft"]);
  });
});
