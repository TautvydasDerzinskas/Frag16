import { describe, expect, it } from "vitest";
import { gunsKeyName, keepGuns, readGuns } from "./csdmGuns";
import { deleteProfile, profileKey } from "./setup/profileStore";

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

const refusing: Pick<Storage, "getItem" | "setItem"> = {
  getItem: () => {
    throw new DOMException("denied", "SecurityError");
  },
  setItem: () => {
    throw new DOMException("full", "QuotaExceededError");
  },
};

describe("CSDM's kept guns", () => {
  it("are kept for the browser, or for each player profile apart", () => {
    const local = memory();
    keepGuns(local, { primary: "ak47", pistol: "deagle" });
    keepGuns(local, { primary: null, pistol: "usp" }, "kid");
    expect(local.getItem("frag16.play.csdm")).toBe("ak47 deagle");
    expect(gunsKeyName("kid")).toBe(`${profileKey("kid")}.csdm`);
    expect(readGuns(local)).toEqual({ primary: "ak47", pistol: "deagle" });
    expect(readGuns(local, "kid")).toEqual({ primary: null, pistol: "usp" });
    expect(readGuns(local, "dad")).toBeNull();
  });

  it("go with the profile they were kept for", () => {
    const local = memory();
    keepGuns(local, { primary: "awp", pistol: null }, "kid");
    deleteProfile(local, "kid");
    expect(readGuns(local, "kid")).toBeNull();
  });

  it("read back nothing the plugin doesn't offer, and never throw", () => {
    const local = memory();
    local.setItem("frag16.play.csdm", "rpg deagle");
    expect(readGuns(local)).toBeNull();
    expect(readGuns(null)).toBeNull();
    expect(readGuns(refusing)).toBeNull();
    expect(() => keepGuns(refusing, { primary: "ak47", pistol: null })).not.toThrow();
    expect(() => keepGuns(null, { primary: "ak47", pistol: null })).not.toThrow();
  });
});
