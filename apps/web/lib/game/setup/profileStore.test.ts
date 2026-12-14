import { describe, expect, it } from "vitest";
import {
  addProfile,
  chooseProfile,
  deleteProfile,
  listProfiles,
  PICTURE_MAX,
  pictureKey,
  profileKey,
  readPicture,
  readProfile,
  savePicture,
  TAB_KEY,
  tabHasChosen,
  tabProfile,
  touchesProfiles,
  updateProfile,
} from "./profileStore";
import { MAX_PROFILES, newProfile, type PlayerProfile } from "./profiles";
import { defaultSetup, withProfile } from "./setup";

/** A browser storage held in memory: one is a browser's localStorage, shared by its tabs, or one tab's session. */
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

/** A storage that reads but won't keep anything new, as a full one. */
function full(storage: Storage): Storage {
  return {
    get length() {
      return storage.length;
    },
    clear: () => storage.clear(),
    getItem: (key) => storage.getItem(key),
    key: (i) => storage.key(i),
    removeItem: (key) => storage.removeItem(key),
    setItem: () => {
      throw new DOMException("full", "QuotaExceededError");
    },
  };
}

const PICTURE = "data:image/png;base64,iVBORw0KGgo=";

function household() {
  const local = memory();
  const dad = newProfile("dad", "Dad", [], 1);
  const kid = newProfile("kid", "Kiddo", [dad], 2);
  addProfile(local, dad);
  addProfile(local, kid, PICTURE);
  return { local, dad, kid };
}

describe("keeping profiles", () => {
  it("keeps each profile under its own key and lists them as they were made", () => {
    const { local, dad, kid } = household();
    expect(local.getItem(profileKey("dad"))).not.toBeNull();
    expect(listProfiles(local)).toEqual([dad, kid]);
    expect(readProfile(local, "kid")).toEqual(kid);
    expect(readPicture(local, "kid")).toBe(PICTURE);
    expect(readPicture(local, "dad")).toBeNull();
  });

  it("leaves out what isn't a profile", () => {
    const { local, dad, kid } = household();
    local.setItem(profileKey("broken"), "{not json");
    local.setItem(profileKey("old"), JSON.stringify({ v: 0 }));
    local.setItem("frag16.play.setup", "{}");
    expect(listProfiles(local)).toEqual([dad, kid]);
    expect(listProfiles(null)).toEqual([]);
  });

  it("won't add a profile whose ID is taken, past the most, or that storage refused", () => {
    const { local, dad } = household();
    expect(addProfile(local, { ...dad, setup: defaultSetup("Impostor") })).toBe(false);
    expect(readProfile(local, "dad")?.setup.name).toBe("Dad");
    expect(addProfile(local, newProfile("bad.id", "Dot", [], 3))).toBe(false);
    expect(addProfile(full(local), newProfile("new", "New", [], 3))).toBe(false);
    expect(addProfile(null, newProfile("new", "New", [], 3))).toBe(false);
    for (let i = listProfiles(local).length; i < MAX_PROFILES; i++)
      expect(addProfile(local, newProfile(`p${i}`, `Player ${i}`, [], 10 + i))).toBe(true);
    expect(addProfile(local, newProfile("one-more", "One more", [], 99))).toBe(false);
    expect(listProfiles(local)).toHaveLength(MAX_PROFILES);
  });

  it("changes only what a save names, so tabs on the same profile keep each other's changes", () => {
    const { local } = household();
    // One tab sets Dad's password while another, opened before, saves the setup it had.
    const stale = readProfile(local, "dad")!;
    updateProfile(local, "dad", { password: { kind: "saved", value: "hunter2" } });
    updateProfile(local, "dad", { setup: withProfile(stale.setup, "best"), used: 50 });
    const dad = readProfile(local, "dad")!;
    expect(dad.password).toEqual({ kind: "saved", value: "hunter2" });
    expect(dad.setup.profile).toBe("best");
    expect(dad.used).toBe(50);
    expect(dad.created).toBe(1);
  });

  it("doesn't bring back a profile another tab deleted", () => {
    const { local } = household();
    deleteProfile(local, "kid");
    expect(updateProfile(local, "kid", { used: 99 })).toBeUndefined();
    expect(readProfile(local, "kid")).toBeUndefined();
    expect(updateProfile(full(local), "dad", { used: 99 })).toBeUndefined();
  });

  it("deletes a profile with everything kept for it, and nothing of anyone else's", () => {
    const { local } = household();
    for (const id of ["kid", "dad"]) local.setItem(`${profileKey(id)}.adminKey.server`, "secret");
    local.setItem("frag16.adminKey.server", "the browser's");
    local.setItem("frag16.play.profile.kiddo", local.getItem(profileKey("kid"))!);
    deleteProfile(local, "kid");
    expect(readProfile(local, "kid")).toBeUndefined();
    expect(local.getItem(pictureKey("kid"))).toBeNull();
    expect(local.getItem(`${profileKey("kid")}.adminKey.server`)).toBeNull();
    expect(listProfiles(local).map((p) => p.id)).toEqual(["dad", "kiddo"]);
    expect(local.getItem(`${profileKey("dad")}.adminKey.server`)).toBe("secret");
    expect(local.getItem("frag16.adminKey.server")).toBe("the browser's");
    expect(() => deleteProfile(null, "dad")).not.toThrow();
  });

  it("keeps only spray pictures the page could have made", () => {
    const { local } = household();
    expect(savePicture(local, "dad", "javascript:alert(1)")).toBe(false);
    expect(savePicture(local, "dad", `data:image/png;base64,${"A".repeat(PICTURE_MAX)}`)).toBe(false);
    expect(readPicture(local, "dad")).toBeNull();
    local.setItem(pictureKey("dad"), "data:text/html,<b>");
    expect(readPicture(local, "dad")).toBeNull();
    expect(savePicture(local, "kid", null)).toBe(true);
    expect(readPicture(local, "kid")).toBeNull();
    expect(savePicture(full(local), "dad", PICTURE)).toBe(false);
  });

  it("keeps a profile whose picture there's no room for, without the picture", () => {
    const local = memory();
    const roomForOne: Storage = {
      ...memory(),
      get length() {
        return local.length;
      },
      getItem: (key) => local.getItem(key),
      key: (i) => local.key(i),
      removeItem: (key) => local.removeItem(key),
      setItem: (key, value) => {
        if (key.endsWith(".spray")) throw new DOMException("full", "QuotaExceededError");
        local.setItem(key, value);
      },
    };
    expect(addProfile(roomForOne, newProfile("dad", "Dad", [], 1), PICTURE)).toBe(true);
    expect(readProfile(local, "dad")).toBeDefined();
    expect(readPicture(local, "dad")).toBeNull();
  });

  it("tells which changes from other tabs are about profiles", () => {
    expect(touchesProfiles(profileKey("dad"))).toBe(true);
    expect(touchesProfiles(pictureKey("dad"))).toBe(true);
    expect(touchesProfiles(null)).toBe(true);
    expect(touchesProfiles("frag16.play.setup")).toBe(false);
  });
});

describe("the profile a tab plays as", () => {
  it("is each tab's own choice: choosing in one tab leaves the other be", () => {
    const { local } = household();
    const tabA = memory();
    const tabB = memory();
    chooseProfile(tabA, "dad");
    chooseProfile(tabB, "kid");
    const profiles = listProfiles(local);
    expect(tabProfile(tabA, profiles)?.id).toBe("dad");
    expect(tabProfile(tabB, profiles)?.id).toBe("kid");
    expect(tabA.getItem(TAB_KEY)).toBe("dad");

    // Both play and save at once: each saves only its own profile.
    const a: PlayerProfile = tabProfile(tabA, profiles)!;
    const b: PlayerProfile = tabProfile(tabB, profiles)!;
    updateProfile(local, a.id, { setup: withProfile(a.setup, "best"), used: 10 });
    updateProfile(local, b.id, { setup: { ...b.setup, fps: true }, used: 11 });
    expect(readProfile(local, "dad")?.setup.profile).toBe("best");
    expect(readProfile(local, "dad")?.setup.fps).toBe(false);
    expect(readProfile(local, "kid")?.setup.fps).toBe(true);
    expect(readProfile(local, "kid")?.setup.profile).toBe("recommended");
  });

  it("starts a new tab on the profile played last, until it chooses", () => {
    const { local } = household();
    updateProfile(local, "dad", { used: 30 });
    const profiles = listProfiles(local);
    const fresh = memory();
    expect(tabHasChosen(fresh, profiles)).toBe(false);
    expect(tabProfile(fresh, profiles)?.id).toBe("dad");
    chooseProfile(fresh, "kid");
    expect(tabHasChosen(fresh, profiles)).toBe(true);
    expect(tabProfile(fresh, profiles)?.id).toBe("kid");
  });

  it("chooses again when its profile was deleted in another tab", () => {
    const { local } = household();
    const tab = memory();
    chooseProfile(tab, "kid");
    deleteProfile(local, "kid");
    const profiles = listProfiles(local);
    expect(tabHasChosen(tab, profiles)).toBe(false);
    expect(tabProfile(tab, profiles)?.id).toBe("dad");
  });

  it("gets by without a session storage, and with no profiles", () => {
    const { local } = household();
    const profiles = listProfiles(local);
    expect(() => chooseProfile(null, "kid")).not.toThrow();
    expect(() => chooseProfile(full(memory()), "kid")).not.toThrow();
    expect(tabHasChosen(null, profiles)).toBe(false);
    expect(tabProfile(null, profiles)?.id).toBe("kid");
    expect(tabProfile(memory(), [])).toBeUndefined();
  });
});
