import { describe, expect, it } from "vitest";
import { CUSTOM_START, PROFILES } from "./graphics";
import {
  defaultSetup,
  nameProblem,
  readSetup,
  setupCommands,
  withPicture,
  withProfile,
  withSetting,
  writeSetup,
} from "./setup";

/** A browser storage held in memory. */
function memory(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (i) => [...items.keys()][i] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, String(value)),
  };
}

const KEY = "frag16.play.setup";

describe("the play setup", () => {
  it("starts on the Recommended profile with the defaults", () => {
    const setup = readSetup(memory(), KEY, "Guest4821");
    expect(setup).toEqual(defaultSetup("Guest4821"));
    expect(setup.flag).toBe("auto");
    expect(setup.profile).toBe("recommended");
    expect(setup.graphics).toEqual(PROFILES.recommended);
    expect(setup.custom).toEqual(CUSTOM_START);
    // The brightest brightness and an unlimited frame rate, without the FPS counter.
    expect(setup.fps).toBe(false);
    expect(setup.picture).toEqual({ brightness: 1, gamma: 3, frameRate: "unlimited" });
    expect(setup.sensitivity).toBe(3);
  });

  it("reads a kept Recommended back as its settings", () => {
    const storage = memory();
    writeSetup(storage, KEY, withProfile(withSetting(defaultSetup("Viper"), "weather", true), "recommended"));
    const setup = readSetup(storage, KEY, "Viper");
    expect(setup.profile).toBe("recommended");
    expect(setup.graphics).toEqual(PROFILES.recommended);
    expect(setup.custom).toEqual({ ...PROFILES.recommended, weather: true });
  });

  it("gives anti-aliasing to a setup kept on Recommended or Best, and leaves Custom's choice alone", () => {
    for (const profile of ["recommended", "best"] as const) {
      const storage = memory();
      writeSetup(storage, KEY, withProfile(defaultSetup("Viper"), profile));
      const raw = JSON.parse(storage.getItem(KEY) ?? "{}");
      // A setup kept before the presets had it stores only the preset's name.
      delete raw.graphics;
      storage.setItem(KEY, JSON.stringify(raw));
      expect(readSetup(storage, KEY, "Viper").graphics.antialias).toBe(true);
    }
    const storage = memory();
    writeSetup(storage, KEY, withProfile(withSetting(defaultSetup("Viper"), "antialias", false), "custom"));
    const kept = readSetup(storage, KEY, "Viper");
    expect(kept.profile).toBe("custom");
    expect(kept.graphics.antialias).toBe(false);
  });

  it("preserves a previously saved Hidden flag choice", () => {
    const storage = memory();
    writeSetup(storage, KEY, { ...defaultSetup("Viper"), flag: "hidden" });
    expect(readSetup(storage, KEY, "Viper").flag).toBe("hidden");
  });

  it("keeps everything but the name, and reads it back", () => {
    const storage = memory();
    const chosen = {
      ...withSetting(defaultSetup("Viper"), "shadows", true),
      spray: { kind: "logo" as const, logo: "skull" as const, colour: "red" as const },
      crosshair: { colour: "yellow" as const, size: "large" as const, translucent: false, dynamic: false },
      fps: true,
      roulette: false,
      sensitivity: 2.4,
      picture: { brightness: 0.85, gamma: 2.4, frameRate: "unlimited" as const },
    };
    writeSetup(storage, KEY, chosen);
    expect(JSON.parse(storage.getItem(KEY)!)).not.toHaveProperty("name");
    expect(readSetup(storage, KEY, "Viper")).toEqual(chosen);
  });

  it("takes a picked profile's settings over the kept mix", () => {
    const storage = memory();
    writeSetup(storage, KEY, withProfile(withSetting(defaultSetup("Viper"), "weather", false), "best"));
    const setup = readSetup(storage, KEY, "Viper");
    expect(setup.profile).toBe("best");
    expect(setup.graphics).toEqual(PROFILES.best);
    expect(setup.custom.weather).toBe(false);
  });

  it("falls back part by part on what it can't read", () => {
    const storage = memory();
    storage.setItem(
      KEY,
      JSON.stringify({
        spray: { kind: "frag16", art: "gone" },
        crosshair: { colour: "green", size: "auto", translucent: true, dynamic: false },
        profile: "ultra",
        custom: { resolution: "4k" },
        fps: "yes",
        roulette: "sometimes",
        sensitivity: 40,
        picture: { brightness: "dark", frameRate: "unlimited" },
        hands: { show: "no", right: true, bob: 1 },
      }),
    );
    const setup = readSetup(storage, KEY, "Viper");
    const fallback = defaultSetup("Viper");
    expect(setup.spray).toEqual(fallback.spray);
    expect(setup.crosshair.dynamic).toBe(false);
    expect(setup.profile).toBe("recommended");
    expect(setup.custom).toEqual(CUSTOM_START);
    expect(setup.fps).toBe(false);
    expect(setup.roulette).toBe(true);
    expect(setup.sensitivity).toBe(3);
    expect(setup.picture).toEqual(fallback.picture);
    expect(setup.hands).toEqual({ show: true, right: true, bob: 1 });

    storage.setItem(KEY, "{not json");
    expect(readSetup(storage, KEY, "Viper")).toEqual(fallback);
    expect(readSetup(null, KEY, "Viper")).toEqual(fallback);
  });

  it("survives a storage that refuses to keep anything", () => {
    const refusing = {
      ...memory(),
      setItem: () => {
        throw new DOMException("full", "QuotaExceededError");
      },
    };
    expect(() => writeSetup(refusing, KEY, defaultSetup("Viper"))).not.toThrow();
  });

  it("switches to Custom when a setting changes, and remembers that mix", () => {
    const changed = withSetting(defaultSetup("Viper"), "resolution", "1440");
    expect(changed.profile).toBe("custom");
    expect(changed.graphics).toEqual({ ...PROFILES.recommended, resolution: "1440" });
    expect(changed.custom).toEqual(changed.graphics);
    const back = withProfile(withProfile(changed, "best"), "custom");
    expect(back.graphics).toEqual(changed.graphics);
  });

  it("leaves brightness, the frame rate and the mouse as they are when a preset is picked", () => {
    const own = {
      ...defaultSetup("Viper"),
      sensitivity: 1.5,
      picture: { brightness: 0.75, gamma: 2.2, frameRate: "unlimited" as const },
    };
    for (const profile of ["recommended", "best", "performance", "custom"] as const) {
      const picked = withProfile(own, profile);
      expect(picked.picture).toEqual(own.picture);
      expect(picked.sensitivity).toBe(1.5);
    }
    expect(withSetting(own, "shadows", true).picture).toEqual(own.picture);
  });

  it("keeps the other picture settings of a profile saved before gamma, and snaps an old brightness", () => {
    const storage = memory();
    storage.setItem(KEY, JSON.stringify({ picture: { brightness: 1.25, frameRate: "screen" } }));
    expect(readSetup(storage, KEY, "Viper").picture).toEqual({ brightness: 1, gamma: 3, frameRate: "screen" });
  });

  it("says what is wrong with a name", () => {
    expect(nameProblem("Guest4821")).toBeUndefined();
    expect(nameProblem("ab")).toBeDefined();
    expect(nameProblem("")).toBeDefined();
  });

  it("turns the setup into console commands, with the spray only when there is one", () => {
    const setup = { ...defaultSetup("Viper"), picture: { brightness: 0.5, gamma: 2.5, frameRate: "screen" as const } };
    const commands = setupCommands(setup, true);
    expect(commands).toContain('cl_crosshair_color "50 250 50"');
    expect(commands).toContain("cl_shadows 0");
    expect(commands).toContain("brightness 0.5");
    expect(commands).toContain("gamma 2.5");
    expect(commands).toContain("r_drawviewmodel 1");
    expect(commands).toContain("cl_righthand 1");
    expect(commands).toContain("cl_bob 0.01");
    expect(commands).toContain("gl_vsync 1");
    expect(commands).toContain("sensitivity 3.0");
    // The engine's FPS text draws under the kill feed: the HUD's own counter shows instead, so it stays off.
    expect(commands).toContain("cl_showfps 0");
    expect(commands).not.toContain("cl_showfps 1");
    expect(commands.at(-1)).toBe("cl_logoext png");
    expect(setupCommands(setup, false)).not.toContain("cl_logoext png");
  });
});

describe("withPicture", () => {
  it("changes the picture and keeps the preset and every other setting", () => {
    const base = withProfile(defaultSetup("Viper"), "best");
    const next = withPicture(base, { brightness: 0.6, gamma: 2.2, frameRate: "screen" });
    expect(next.picture).toEqual({ brightness: 0.6, gamma: 2.2, frameRate: "screen" });
    expect(next.profile).toBe("best");
    expect({ ...next, picture: base.picture }).toEqual(base);
  });
});
