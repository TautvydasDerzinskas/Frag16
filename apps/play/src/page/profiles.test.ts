import { describe, expect, it } from "vitest";
import { adminKey, adminKeyName } from "../../../web/lib/game/adminKey";
import { addProfile, listProfiles, readPicture } from "../../../web/lib/game/setup/profileStore";
import { newProfile } from "../../../web/lib/game/setup/profiles";
import { defaultSetup, withSetting, writeSetup } from "../../../web/lib/game/setup/setup";
import { FIRST_PROFILE, loadProfiles, profileStorage } from "./profiles";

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

const PICTURE = "data:image/png;base64,iVBORw0KGgo=";
const SECRET = "S".repeat(22);

/** The browser as the page left it before profiles: a name, a setup, a picture spray and an admin secret. */
function before() {
  const local = memory();
  const setup = {
    ...withSetting(defaultSetup("Viper"), "shadows", true),
    spray: { kind: "picture" as const },
    fps: true,
  };
  writeSetup(local, "frag16.play.setup", setup);
  local.setItem("frag16.play.name", "Viper");
  local.setItem("frag16.play.spray", PICTURE);
  local.setItem(adminKeyName("server"), SECRET);
  return { local, setup };
}

describe("the play page's profiles", () => {
  it("turns the setup kept before profiles into the first profile, and forgets the old keys", () => {
    const { local, setup } = before();
    const [first, ...rest] = loadProfiles(local, 1000);
    expect(rest).toEqual([]);
    expect(first).toEqual({
      id: FIRST_PROFILE,
      avatar: { kind: "initials", colour: "sand" },
      setup,
      password: { kind: "none" },
      created: 1000,
      used: 1000,
    });
    expect(readPicture(local, FIRST_PROFILE)).toBe(PICTURE);
    // The server still knows the first profile as its admin, and no other profile by the browser's old secret.
    expect(adminKey(local, "server", { profile: FIRST_PROFILE })).toBe(SECRET);
    expect(local.getItem(adminKeyName("server"))).toBeNull();
    for (const key of ["frag16.play.name", "frag16.play.setup", "frag16.play.spray"])
      expect(local.getItem(key)).toBeNull();
  });

  it("reads the profiles kept from then on, without making the first again", () => {
    const { local } = before();
    const first = loadProfiles(local, 1000);
    addProfile(local, newProfile("kid", "Kiddo", first, 2000));
    expect(loadProfiles(local, 3000).map((p) => p.id)).toEqual([FIRST_PROFILE, "kid"]);
    expect(loadProfiles(local, 3000)[0]).toEqual(first[0]);
  });

  it("makes a guest the first profile when nothing was kept", () => {
    const local = memory();
    const [first] = loadProfiles(local, 5, () => 0.5);
    expect(first?.setup).toEqual(defaultSetup("Guest5500"));
    expect(listProfiles(local)).toEqual([first]);
    expect(local.length).toBe(1);
  });

  it("makes one first profile when two tabs open at once", () => {
    const { local } = before();
    // Tab B has read the old keys; tab A makes the first profile before B keeps its own.
    let tabA: ReturnType<typeof loadProfiles> = [];
    const tabBView: Storage = {
      ...local,
      get length() {
        return local.length;
      },
      key: (i) => local.key(i),
      removeItem: (key) => local.removeItem(key),
      setItem: (key, value) => local.setItem(key, value),
      getItem: (key) => {
        if (key === `frag16.play.profile.${FIRST_PROFILE}` && tabA.length === 0) tabA = loadProfiles(local, 1000);
        return local.getItem(key);
      },
    };
    const tabB = loadProfiles(tabBView, 1001);
    expect(tabA).toHaveLength(1);
    expect(tabB).toEqual(tabA);
    expect(listProfiles(local)).toHaveLength(1);
    expect(adminKey(local, "server", { profile: FIRST_PROFILE })).toBe(SECRET);
    expect(local.getItem("frag16.play.name")).toBeNull();
  });

  it("keeps the old keys when there is no room for the profile, and plays as it this visit", () => {
    const { local, setup } = before();
    const full: Storage = {
      ...local,
      get length() {
        return local.length;
      },
      getItem: (key) => local.getItem(key),
      key: (i) => local.key(i),
      removeItem: (key) => local.removeItem(key),
      setItem: () => {
        throw new DOMException("full", "QuotaExceededError");
      },
    };
    const [first] = loadProfiles(full, 1000);
    expect(first?.setup).toEqual(setup);
    expect(local.getItem("frag16.play.setup")).not.toBeNull();
    expect(local.getItem(adminKeyName("server"))).toBe(SECRET);
    expect(loadProfiles(null, 1000, () => 0)[0]?.setup.name).toBe("Guest1000");
  });

  it("keeps profiles in the browser's storage, or in memory for this visit where it won't keep one", () => {
    const { local, setup } = before();
    expect(profileStorage(local, 1000)).toBe(local);
    expect(listProfiles(local).map((p) => p.id)).toEqual([FIRST_PROFILE]);

    const refusing = before();
    const full: Storage = {
      ...refusing.local,
      get length() {
        return refusing.local.length;
      },
      getItem: (key) => refusing.local.getItem(key),
      key: (i) => refusing.local.key(i),
      removeItem: (key) => refusing.local.removeItem(key),
      setItem: () => {
        throw new DOMException("full", "QuotaExceededError");
      },
    };
    const memory = profileStorage(full, 1000);
    expect(memory).not.toBe(full);
    expect(listProfiles(memory).map((p) => p.setup)).toEqual([setup]);
    expect(listProfiles(profileStorage(null, 1000, () => 0)).map((p) => p.setup.name)).toEqual(["Guest1000"]);
  });
});
