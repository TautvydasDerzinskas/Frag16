import { describe, expect, it } from "vitest";
import { HTTP_TIMEOUT, hudScale, joinCommands, RATE } from "./startup";

const at = { name: "Guest42", address: "10.0.0.1:27015" };

describe("join commands", () => {
  it("sets the client up before it connects", () => {
    const commands = joinCommands(at);
    expect(commands.at(-1)).toBe("connect 10.0.0.1:27015");
    expect(commands).toContain('name "Guest42"');
    // Downloads stay on, and developer-mode warnings stay off the game screen, both set before connecting.
    const before = commands.slice(0, -1);
    expect(before).toContain("cl_allowdownload 1");
    expect(before).toContain("con_notifytime 0");
    // Plugins that know our HUD (Frag16 Server's Zombie Plague) leave their own notices out for us.
    expect(before).toContain("setinfo _hud web");
    // Number keys switch weapons at once, without the weapon menu.
    expect(before).toContain("hud_fastswitch 1");
    // The radio menus as text menus, not touch-screen buttons a desktop never shows.
    expect(before).toContain("_extended_menus 0");
    // C crouches (Ctrl+W, crouching forward on Ctrl, closes the tab), and the report radio menu moves to V.
    expect(before).toContain("bind c +duck");
    expect(before).toContain("bind v radio3");
    // As many updates as the server will send: the default chokes in a crowded fight.
    expect(before).toContain(`rate ${RATE}`);
  });

  it("closes the native loading console in the first game frame", () => {
    const commands = joinCommands(at);
    expect(commands.slice(0, -1)).toContain("scr_conspeed 10000000");
  });

  it("hides the engine build in the bottom corner on join and focus changes", () => {
    expect(joinCommands(at).slice(0, -1)).toContain("scr_drawversion 0");
  });

  it("gives up on a server's HTTP downloads within seconds, so the server sends a missing file itself", () => {
    const commands = joinCommands(at);
    const timeout = commands.indexOf(`http_timeout ${HTTP_TIMEOUT}`);
    // Set before connecting: the server names its download address as the join starts.
    expect(timeout).toBeGreaterThan(-1);
    expect(timeout).toBeLessThan(commands.length - 1);
    // The engine's own default is 45 seconds a file, which the join's stall watch (90 s) can't wait out twice.
    expect(HTTP_TIMEOUT).toBeLessThanOrEqual(2);
  });

  it("stops the renderer asking the GPU for errors, which stalls every frame it draws", () => {
    const commands = joinCommands(at);
    expect(commands.indexOf("gl_check_errors 0")).toBeGreaterThan(-1);
    expect(commands.indexOf("gl_check_errors 0")).toBeLessThan(commands.indexOf("connect 10.0.0.1:27015"));
  });

  it("runs the player's settings after ours, before connecting", () => {
    const commands = joinCommands({ ...at, settings: ["cl_shadows 0", "r_dynamic 0"] });
    expect(commands.slice(-3)).toEqual(["cl_shadows 0", "r_dynamic 0", "connect 10.0.0.1:27015"]);
  });

  it("scales the game's own HUD by the screen's pixel ratio, to the size of ours", () => {
    // A Retina screen: the engine renders two pixels per CSS pixel, which drew its HUD half the size of ours.
    expect(joinCommands({ ...at, pixelRatio: 2 }).slice(0, -1)).toContain("hud_scale 2");
    // One to one, set anyway: the engine keeps the last value it was given between visits.
    expect(joinCommands(at)).toContain("hud_scale 1");
    expect(hudScale(1.25)).toBe(1.25);
    expect(hudScale(2.6666667)).toBe(2.67);
    // Zoomed out in the browser, the page's pixels are smaller than the screen's: the HUD shrinks with ours.
    expect(hudScale(0.8)).toBe(0.8);
    expect(hudScale(0)).toBe(1);
    expect(hudScale(Number.NaN)).toBe(1);
  });

  it("grows the game's own HUD with ours on a big picture (lib/game/hudSize)", () => {
    // 2560 × 1440 at one pixel to one: ours draws twice its designed size, and so does the game's.
    expect(hudScale(1, 2)).toBe(2);
    // The same picture drawn at 1080p (a pixel ratio of 0.75): the game's HUD still matches ours.
    expect(hudScale(0.75, 2)).toBe(1.5);
    // A Retina laptop's 1920 × 1080 window: two pixels per CSS pixel, half again bigger.
    expect(hudScale(2, 1.5)).toBe(3);
    expect(hudScale(2.6666667, 1.06)).toBe(2.83);
    // No size, or none that makes sense, leaves it at the pixel ratio's.
    expect(hudScale(2, 0)).toBe(2);
    expect(hudScale(2, Number.NaN)).toBe(2);
  });

  it("joins with the game's own HUD grown to the size of ours", () => {
    // A Retina laptop's 1920 × 1080 window: our HUD draws at 1.5 times its designed size, the game's at 2 × 1.5.
    const commands = joinCommands({ ...at, pixelRatio: 2, hudSize: 1.5 });
    expect(commands).toContain("hud_scale 3");
    expect(commands.filter((c) => c.startsWith("hud_scale"))).toHaveLength(1);
    // A 4K screen at one pixel to one: the size's cap, 3.
    expect(joinCommands({ ...at, hudSize: 3 })).toContain("hud_scale 3");
  });

  it("tells the server's admin plugin this browser's secret, before connecting", () => {
    const commands = joinCommands({ ...at, adminKey: "Ab3_-xY9Ab3_-xY9Ab3_-x" });
    expect(commands.indexOf('setinfo _oa "Ab3_-xY9Ab3_-xY9Ab3_-x"')).toBeGreaterThanOrEqual(0);
    expect(commands.indexOf('setinfo _oa "Ab3_-xY9Ab3_-xY9Ab3_-x"')).toBeLessThan(commands.length - 1);
    // Without one, or with one that could end the command, nothing is set.
    expect(joinCommands(at).some((c) => c.startsWith("setinfo _oa"))).toBe(false);
    expect(joinCommands({ ...at, adminKey: 'x";quit' }).some((c) => c.startsWith("setinfo _oa"))).toBe(false);
  });

  it("sends a player profile's admin password with its name, beside its secret", () => {
    const commands = joinCommands({ ...at, name: "Viper", adminKey: "A".repeat(22), adminPassword: "hunter 2;x" });
    const password = commands.indexOf('setinfo _pw "hunter 2;x"');
    // The plugin checks the name the player joins with against the password, so both are set before connecting.
    expect(password).toBeGreaterThan(commands.indexOf('name "Viper"'));
    expect(password).toBeLessThan(commands.length - 1);
    expect(commands).toContain(`setinfo _oa "${"A".repeat(22)}"`);
    // None, or one that could end the command or break the userinfo string, isn't sent.
    const sendsPassword = (adminPassword?: string) =>
      joinCommands({ ...at, adminPassword }).some((c) => c.startsWith("setinfo _pw"));
    expect(sendsPassword()).toBe(false);
    expect(sendsPassword("")).toBe(false);
    expect(sendsPassword('x";quit')).toBe(false);
    expect(sendsPassword("back\\slash")).toBe(false);
    expect(sendsPassword("line\nbreak")).toBe(false);
  });
});
