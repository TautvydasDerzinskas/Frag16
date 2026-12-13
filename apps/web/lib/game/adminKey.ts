// The browser's secret for a server's admin plugin (frag16_admin.sma), sent as userinfo "_oa" when joining. The plugin
// keeps only its hash, for the admins it knows, so the secret is how a server knows us again without accounts. Each
// server gets its own: a server never learns the secret another server knows us by. Keys starting with "_" stay on
// the server; other players never see them. With player profiles (setup/profiles.ts) each profile has its own, kept
// with the profile's keys, so one person's admin role doesn't come with another's profile in the same browser.
import { profileKey } from "./setup/profileStore";

/** As long as the secrets the plugin makes itself for desktop clients. */
export const ADMIN_KEY_LENGTH = 22;
/** 64 letters, so each random byte's low six bits pick one evenly; none is special in userinfo or the console. */
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const VALID = /^[A-Za-z0-9_-]{22}$/;

type Store = Pick<Storage, "getItem" | "setItem">;
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** Where the secret for `server` is kept: the browser's, or a player profile's. */
export const adminKeyName = (server: string, profile?: string): string =>
  profile === undefined ? `frag16.adminKey.${server}` : `${profileKey(profile)}.adminKey.${server}`;

type Options = {
  /** The player profile joining, which has a secret of its own. */
  profile?: string;
  bytes?: (n: number) => Uint8Array;
};

/**
 * The secret this browser, or this player profile, uses on `server`, made and kept in `storage` the first time.
 * Without storage (a private window that refuses it) the secret lasts this visit only.
 */
export function adminKey(storage: Store | null, server: string, { profile, bytes = random }: Options = {}): string {
  const name = adminKeyName(server, profile);
  try {
    const kept = storage?.getItem(name);
    if (kept && VALID.test(kept)) return kept;
  } catch {
    // Storage refused: a new secret, for this visit.
  }
  const secret = Array.from(bytes(ADMIN_KEY_LENGTH), (b) => ALPHABET[b & 63]).join("");
  try {
    storage?.setItem(name, secret);
  } catch {
    // As above.
  }
  return secret;
}
