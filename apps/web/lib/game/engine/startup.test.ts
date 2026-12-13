import { describe, expect, it } from "vitest";
import { joinCommands } from "./startup";

describe("join commands", () => {
  it("sets the client up before it connects", () => {
    const commands = joinCommands("Guest42", "10.0.0.1:27015");
    expect(commands.at(-1)).toBe("connect 10.0.0.1:27015");
    expect(commands).toContain('name "Guest42"');
    // Downloads stay on, and developer-mode warnings stay off the game screen, both set before connecting.
    const before = commands.slice(0, -1);
    expect(before).toContain("cl_allowdownload 1");
    expect(before).toContain("con_notifytime 0");
    // Plugins that know our HUD (Outpost's Zombie Plague) leave their own notices out for us.
    expect(before).toContain("setinfo _hud web");
    // Number keys switch weapons at once, without the weapon menu.
    expect(before).toContain("hud_fastswitch 1");
  });
});
