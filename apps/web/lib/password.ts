import "server-only";
import { hash, verify } from "@node-rs/argon2";

// Argon2id with OWASP's baseline parameters (19 MiB, 2 passes, 1 lane).
const OPTS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (password: string) => hash(password, OPTS);

let dummy: Promise<string> | null = null;

/** Verifies; for unknown accounts pass null and it still spends the same time, so emails cannot be probed. */
export async function checkPassword(stored: string | null, password: string): Promise<boolean> {
  if (!stored || !stored.startsWith("$argon2")) {
    dummy ??= hashPassword("timing-equalizer");
    await verify(await dummy, password).catch(() => false);
    return false;
  }
  return verify(stored, password).catch(() => false);
}
