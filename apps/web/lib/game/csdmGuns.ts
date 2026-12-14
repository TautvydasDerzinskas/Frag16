// The guns a player comes back with on CSDM servers (match/csdm.ts), kept in the browser so that the first spawn on any
// CSDM server gives them at once. With player profiles (setup/profiles.ts) each profile keeps its own, beside its
// other keys, so deleting the profile deletes them. Storage that refuses never throws: the guns just aren't kept.
import { type Loadout, parseLoadout, serializeLoadout } from "./match/csdm";
import { profileKey } from "./setup/profileStore";

type Store = Pick<Storage, "getItem" | "setItem">;

/** Where the guns are kept: the browser's, or a player profile's. */
export const gunsKeyName = (profile?: string): string =>
  profile === undefined ? "frag16.play.csdm" : `${profileKey(profile)}.csdm`;

/** The guns kept; null when none are, or what's kept isn't guns the plugin offers. */
export function readGuns(storage: Store | null, profile?: string): Loadout | null {
  try {
    return parseLoadout(storage?.getItem(gunsKeyName(profile)));
  } catch {
    return null;
  }
}

export function keepGuns(storage: Store | null, loadout: Loadout, profile?: string): void {
  try {
    storage?.setItem(gunsKeyName(profile), serializeLoadout(loadout));
  } catch {
    // Refused: chosen again next time.
  }
}
