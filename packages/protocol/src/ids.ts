/** Base58: no 0, O, I or l, so ids survive being read aloud or typed from a screenshot. */
const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const LIMIT = 256 - (256 % ALPHABET.length); // reject bytes >= 232 so every symbol is equally likely

export type IdPrefix = "usr" | "cln" | "srv" | "hst" | "room" | "ses";

/** Prefixed random id, for example `usr_7Hq2mXc9KpLa`. 12 base58 symbols is about 70 bits. */
export function newId(prefix: IdPrefix, length = 12): string {
  let out = "";
  const bytes = new Uint8Array(length * 2);
  while (out.length < length) {
    crypto.getRandomValues(bytes);
    for (const b of bytes) {
      if (b < LIMIT) out += ALPHABET[b % ALPHABET.length];
      if (out.length === length) break;
    }
  }
  return `${prefix}_${out}`;
}

export const idPattern = (prefix: IdPrefix) => new RegExp(`^${prefix}_[0-9A-Za-z]{8,32}$`);
