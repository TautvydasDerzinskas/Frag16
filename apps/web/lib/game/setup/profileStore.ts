// Where player profiles (profiles.ts) are kept in the browser (design/play-profiles.html). Several people can play
// from one browser at once, in separate tabs, so:
//
//   - each profile has its own localStorage keys, and there is no shared list to rewrite: tabs playing as different
//     profiles never write the same key, so saving one never overwrites another;
//   - a save changes only the parts it names, read afresh, so two tabs on the same profile lose as little as can be;
//   - which profile a tab plays as is kept in that tab's sessionStorage, so choosing in one tab leaves the others be.
//
//   frag16.play.profile.<id>                   the profile: name, avatar, setup, password, when made and last played
//   frag16.play.profile.<id>.spray             its own spray picture, a PNG data URL (too big for the record)
//   frag16.play.profile.<id>.adminKey.<server> its secret for a server's admin plugin (lib/game/adminKey)
//   frag16.play.tab.profile  (sessionStorage)  the profile this tab plays as
//
// Every function takes the storage it works on, so it runs without a browser in tests. A refused or full storage
// never throws: it only means less is kept.
import { byCreated, MAX_PROFILES, parseProfile, type PlayerProfile, PROFILE_ID, serializeProfile } from "./profiles";

/** The browser's localStorage, or what tests give instead. */
export type ProfileStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
/** A tab's sessionStorage. */
export type TabStorage = Pick<Storage, "getItem" | "setItem">;

export const PROFILE_PREFIX = "frag16.play.profile.";
export const profileKey = (id: string): string => `${PROFILE_PREFIX}${id}`;
export const pictureKey = (id: string): string => `${profileKey(id)}.spray`;
export const TAB_KEY = "frag16.play.tab.profile";

const RECORD = /^frag16\.play\.profile\.([A-Za-z0-9_-]{1,32})$/;

/** A 128 by 128 PNG is a few dozen kilobytes; anything far bigger wasn't made by the page. */
export const PICTURE_MAX = 400_000;

/** Every key in the storage; none where it refuses. */
function allKeys(local: ProfileStorage): string[] {
  const keys: string[] = [];
  try {
    for (let i = 0; i < local.length; i++) {
      const key = local.key(i);
      if (key !== null) keys.push(key);
    }
  } catch {
    // Refused: nothing to list.
  }
  return keys;
}

export function readProfile(local: ProfileStorage | null, id: string): PlayerProfile | undefined {
  try {
    return parseProfile(id, JSON.parse(local?.getItem(profileKey(id)) ?? "null"));
  } catch {
    return undefined;
  }
}

/** The profiles kept in this browser, as they were made. */
export function listProfiles(local: ProfileStorage | null): PlayerProfile[] {
  if (!local) return [];
  const profiles: PlayerProfile[] = [];
  for (const key of allKeys(local)) {
    const id = RECORD.exec(key)?.[1];
    const profile = id === undefined ? undefined : readProfile(local, id);
    if (profile) profiles.push(profile);
  }
  return profiles.sort(byCreated);
}

/**
 * Keeps a new profile, and its spray picture if it has one. False, and nothing kept, when its ID is taken (by the
 * same first profile from another tab, say), there are MAX_PROFILES already, or the storage refused.
 */
export function addProfile(
  local: ProfileStorage | null,
  profile: PlayerProfile,
  picture: string | null = null,
): boolean {
  if (!local || !PROFILE_ID.test(profile.id)) return false;
  try {
    if (local.getItem(profileKey(profile.id)) !== null || listProfiles(local).length >= MAX_PROFILES) return false;
    local.setItem(profileKey(profile.id), serializeProfile(profile));
  } catch {
    return false;
  }
  // A picture the storage has no room for costs the picture, not the profile.
  if (picture !== null) savePicture(local, profile.id, picture);
  return true;
}

/** What a save can change. The ID and when it was made stay. */
export type ProfileChange = Partial<Pick<PlayerProfile, "avatar" | "setup" | "password" | "used">>;

/**
 * Changes only what `change` names, in the profile as kept now: a tab saving its setup doesn't undo a password
 * another tab just set for the same profile. Undefined, and nothing kept, when the profile is gone (another tab
 * deleted it: a save doesn't bring it back) or the storage refused.
 */
export function updateProfile(
  local: ProfileStorage | null,
  id: string,
  change: ProfileChange,
): PlayerProfile | undefined {
  const kept = readProfile(local, id);
  if (!local || !kept) return undefined;
  const next: PlayerProfile = { ...kept, ...change };
  try {
    local.setItem(profileKey(id), serializeProfile(next));
  } catch {
    return undefined;
  }
  return next;
}

/** Removes the profile and everything kept for it: its picture and its admin secrets. */
export function deleteProfile(local: ProfileStorage | null, id: string): void {
  if (!local) return;
  const own = `${profileKey(id)}.`;
  for (const key of allKeys(local)) {
    if (key !== profileKey(id) && !key.startsWith(own)) continue;
    try {
      local.removeItem(key);
    } catch {
      // Refused: it stays.
    }
  }
}

/** Whether `value` is a spray picture the page could have made: a PNG data URL of a sensible size. */
export function usablePicture(value: string | null | undefined): value is string {
  return typeof value === "string" && value.startsWith("data:image/png;base64,") && value.length <= PICTURE_MAX;
}

/** The profile's own spray picture, if it has a usable one. */
export function readPicture(local: ProfileStorage | null, id: string): string | null {
  try {
    const picture = local?.getItem(pictureKey(id));
    return usablePicture(picture) ? picture : null;
  } catch {
    return null;
  }
}

/** Keeps the profile's spray picture, or forgets it for null. False when it couldn't (not one, or no room). */
export function savePicture(local: ProfileStorage | null, id: string, picture: string | null): boolean {
  if (!local) return false;
  try {
    if (picture === null) local.removeItem(pictureKey(id));
    else if (usablePicture(picture)) local.setItem(pictureKey(id), picture);
    else return false;
    return true;
  } catch {
    return false;
  }
}

/** Whether another tab's change (a `storage` event's key; null when it cleared everything) touched the profiles. */
export const touchesProfiles = (key: string | null): boolean => key === null || key.startsWith(PROFILE_PREFIX);

// ---- Which profile this tab plays as ----

function chosenId(session: TabStorage | null): string | null {
  try {
    return session?.getItem(TAB_KEY) ?? null;
  } catch {
    return null;
  }
}

/** Whether this tab chose a profile that is still there. Until it has, a page with several profiles asks. */
export function tabHasChosen(session: TabStorage | null, profiles: readonly PlayerProfile[]): boolean {
  const id = chosenId(session);
  return profiles.some((p) => p.id === id);
}

/** The profile this tab plays as: the one it chose, else the one played last anywhere, else the first. */
export function tabProfile(session: TabStorage | null, profiles: readonly PlayerProfile[]): PlayerProfile | undefined {
  const id = chosenId(session);
  const chosen = profiles.find((p) => p.id === id);
  if (chosen) return chosen;
  return [...profiles].sort((a, b) => b.used - a.used || byCreated(a, b))[0];
}

/** Plays this tab as `id`. Other tabs keep their own choice; a new tab starts from the one played last. */
export function chooseProfile(session: TabStorage | null, id: string): void {
  try {
    session?.setItem(TAB_KEY, id);
  } catch {
    // Refused: this tab asks again after a reload.
  }
}
