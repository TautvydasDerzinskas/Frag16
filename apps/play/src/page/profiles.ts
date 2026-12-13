// The play page's player profiles (design/play-profiles.html; lib/game/setup/profiles.ts and profileStore.ts). The
// first visit since profiles turns the one setup the page kept before into the first profile. Kept free of the DOM so
// it is unit tested.
import { adminKeyName } from "../../../web/lib/game/adminKey";
import { memoryStorage } from "../../../web/lib/game/setup/profileBook";
import { addProfile, listProfiles, readProfile } from "../../../web/lib/game/setup/profileStore";
import { newProfile, type PlayerProfile } from "../../../web/lib/game/setup/profiles";
import { loadSetup, NAME_KEY, PICTURE_KEY, SERVER_ID, SETUP_KEY } from "./server";

/** The first profile's ID: always the same, so two tabs opened at once after the update make one profile, not two. */
export const FIRST_PROFILE = "first";

/**
 * The profiles kept in this browser. With none yet, the first is made from what the page kept before profiles: the
 * name, the setup, the spray picture and the admin secret, so the server still knows its owner as its admin. The old
 * keys go once the profile is kept. With nothing kept before, the first profile is a new guest. Without storage it
 * lasts this visit.
 */
export function loadProfiles(
  local: Storage | null,
  now: number = Date.now(),
  random: () => number = Math.random,
): PlayerProfile[] {
  const kept = listProfiles(local);
  if (kept.length > 0) return kept;
  // loadSetup keeps a guest name under NAME_KEY when there was none; it goes with the other old keys below.
  const { setup, picture } = loadSetup(local, random);
  const first = newProfile(FIRST_PROFILE, setup.name, [], now, setup);
  // Another tab may have just made the first profile: theirs stays, and is the same one.
  addProfile(local, first, picture);
  if (!local || !readProfile(local, FIRST_PROFILE)) return [first];
  try {
    const secret = local.getItem(adminKeyName(SERVER_ID));
    const target = adminKeyName(SERVER_ID, FIRST_PROFILE);
    if (secret !== null && local.getItem(target) === null) local.setItem(target, secret);
    for (const key of [NAME_KEY, SETUP_KEY, PICTURE_KEY, adminKeyName(SERVER_ID)]) local.removeItem(key);
  } catch {
    // Refused: the old keys stay, and nothing reads them again now there is a profile.
  }
  return listProfiles(local);
}

/**
 * Where the page keeps its profiles: the browser's storage, with the profiles loaded (the first one made on the first
 * visit), or, where the browser won't keep a profile, storage in memory with the first one, for this visit.
 */
export function profileStorage(
  local: Storage | null,
  now: number = Date.now(),
  random: () => number = Math.random,
): Storage {
  const [first] = loadProfiles(local, now, random);
  if (local && listProfiles(local).length > 0) return local;
  const memory = memoryStorage();
  if (first) addProfile(memory, first);
  return memory;
}
