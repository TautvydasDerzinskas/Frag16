// A page's player profiles, bound to its storage (profileStore.ts): everything the play setup window reads and
// changes (components/game/setup/PlayStart). The page makes one (apps/play's main.tsx), so the window's components
// never touch storage themselves, and tests use one over storage held in memory.
import { adminKey } from "../adminKey";
import {
  addProfile,
  chooseProfile,
  deleteProfile,
  listProfiles,
  type ProfileChange,
  type ProfileStorage,
  readPicture,
  readProfile,
  savePicture,
  tabHasChosen,
  tabProfile,
  type TabStorage,
  updateProfile,
} from "./profileStore";
import { type Avatar, newProfile, newProfileId, type Password, type PlayerProfile } from "./profiles";
import type { Picture } from "./picture";
import { type PlaySetup, withPicture } from "./setup";
import { DEFAULT_SPRAY } from "./spray";

/** What the profile editor makes: a name, an avatar and a password, and the setup to start from (else the defaults). */
export type NewProfile = {
  name: string;
  avatar: Avatar;
  password: Password;
  setup?: PlaySetup;
  picture?: string | null;
};

/** A profile opened to play: its setup as the window shows it, and its spray picture. */
export type OpenProfile = { profile: PlayerProfile; setup: PlaySetup; picture: string | null };

export type ProfileBook = {
  /** The profiles, as they were made. */
  list(): PlayerProfile[];
  /** The profile this tab plays as, and whether it chose it: until it has, with several profiles, the page asks. */
  tab(): { profile: PlayerProfile | undefined; chosen: boolean };
  /** Plays this tab as the profile. Other tabs keep theirs. */
  choose(id: string): void;
  /** The profile, its setup and its spray picture; undefined when it is gone. */
  open(id: string): OpenProfile | undefined;
  /** Makes a profile; undefined when it couldn't be kept (the most profiles, or a full storage). */
  add(profile: NewProfile): PlayerProfile | undefined;
  /** Changes the parts of the profile named, and its spray picture when one is given (null forgets it). */
  save(id: string, change: ProfileChange, picture?: string | null): PlayerProfile | undefined;
  remove(id: string): void;
  /** The profile's secret for the server's admin plugin, made the first time. */
  adminKey(id: string): string;
  /** Calls back when another tab changes the profiles; returns how to stop. */
  watch(onChange: () => void): () => void;
};

type Options = {
  local: ProfileStorage;
  session: TabStorage;
  /** The server the admin secrets are for (GameServerInfo's id). */
  server: string;
  watch?: (onChange: () => void) => () => void;
  now?: () => number;
};

export function openProfileBook({
  local,
  session,
  server,
  watch = () => () => {},
  now = Date.now,
}: Options): ProfileBook {
  return {
    list: () => listProfiles(local),
    tab: () => {
      const profiles = listProfiles(local);
      return { profile: tabProfile(session, profiles), chosen: tabHasChosen(session, profiles) };
    },
    choose: (id) => chooseProfile(session, id),
    open: (id) => {
      const profile = readProfile(local, id);
      if (!profile) return undefined;
      const picture = readPicture(local, id);
      // A picture spray whose picture is gone falls back to the default spray.
      const setup =
        profile.setup.spray.kind === "picture" && picture === null
          ? { ...profile.setup, spray: DEFAULT_SPRAY }
          : profile.setup;
      return { profile, setup, picture };
    },
    add: ({ name, avatar, password, setup, picture = null }) => {
      const made = newProfile(newProfileId(), name.trim(), listProfiles(local), now(), setup);
      const profile: PlayerProfile = { ...made, avatar, password };
      return addProfile(local, profile, picture) ? profile : undefined;
    },
    save: (id, change, picture) => {
      const saved = updateProfile(local, id, change);
      if (saved && picture !== undefined) savePicture(local, id, picture);
      return saved;
    },
    remove: (id) => deleteProfile(local, id),
    adminKey: (id) => adminKey(local, server, { profile: id }),
    watch,
  };
}

/**
 * Turns the FPS counter on or off in a profile's kept setup (Shift+F or F8 in the game). The setup is read afresh, so
 * nothing else changes, whatever another tab playing the same profile kept since. False if the profile is gone.
 */
export function keepFps(book: ProfileBook, id: string, on: boolean): boolean {
  const kept = book.open(id);
  return kept !== undefined && book.save(id, { setup: { ...kept.setup, fps: on } }) !== undefined;
}

/** Keeps a picture changed in the game's menu in a profile's setup, as `keepFps` does; false when the profile is gone. */
export function keepPicture(book: ProfileBook, id: string, picture: Picture): boolean {
  const kept = book.open(id);
  return kept !== undefined && book.save(id, { setup: withPicture(kept.setup, picture) }) !== undefined;
}

/** A storage held in memory, for a browser that refuses its own: the profiles then last this visit. */
export function memoryStorage(): Storage {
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
