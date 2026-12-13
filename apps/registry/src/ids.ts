// Random ids, tokens and nonces, and the hash a token is kept as. Web Crypto, so the same code runs in the Worker and
// in tests.

/** Random bytes; the Worker passes crypto's, tests their own. */
export type Random = (size: number) => Uint8Array;

export const cryptoRandom: Random = (size) => crypto.getRandomValues(new Uint8Array(size));

const base64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

/** A short id for the list and the unregister URL: 10 characters without look-alikes (no l, o, 0 or 1). */
export const newId = (random: Random): string =>
  Array.from(random(10), (byte) => ALPHABET[byte % ALPHABET.length]).join("");

/** The secret that unregisters a server: 32 random bytes. */
export const newToken = (random: Random): string => base64url(random(32));

/** A one-time value for a check: 18 random bytes, 24 characters. */
export const newNonce = (random: Random): string => base64url(random(18));

/** SHA-256 of a token, as hex: what the database keeps. */
export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
