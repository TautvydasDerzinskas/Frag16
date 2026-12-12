import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** The monorepo keeps one .env at its root. Values already in the environment win. */
export function loadRootEnv(): void {
  const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
  const file = join(root, ".env");
  if (existsSync(file)) process.loadEnvFile(file);
}

export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name} (see .env.example)`);
  return v;
}
