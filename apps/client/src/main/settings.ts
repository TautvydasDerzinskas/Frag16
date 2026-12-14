// The client's own settings, in client.json: only what belongs to this computer rather than to a player. Everything a
// player sets lives in their profile, in the window.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute } from "node:path";

export type ClientSettings = {
  /** A folder holding valve/ and cstrike/ the player chose, read above Steam's. */
  gameFolder?: string;
};

/** The settings kept in `file`; none for a file that's missing or isn't the client's. */
export function loadSettings(file: string): ClientSettings {
  try {
    const kept = JSON.parse(readFileSync(file, "utf8")) as unknown;
    if (typeof kept !== "object" || kept === null) return {};
    const { gameFolder } = kept as Record<string, unknown>;
    return typeof gameFolder === "string" && isAbsolute(gameFolder) ? { gameFolder } : {};
  } catch {
    return {};
  }
}

/** Keeps the settings in `file`, whole or not at all. */
export function saveSettings(file: string, settings: ClientSettings): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file + ".part", JSON.stringify(settings, null, 2) + "\n");
  renameSync(file + ".part", file);
}
