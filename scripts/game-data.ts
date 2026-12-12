// Links apps/outpost/server-data to a folder holding Valve's game data. Used by setup.ts; Node standard library only.
import { existsSync, lstatSync, readlinkSync, symlinkSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

/** True when `dir` holds Valve's valve/ and cstrike/ game data. */
export const validGameData = (dir: string | undefined): dir is string =>
  !!dir && existsSync(join(dir, "valve", "gfx.wad")) && existsSync(join(dir, "cstrike", "liblist.gam"));

/**
 * Points `target` at the first valid folder in `candidates`.
 * A link at `target` whose folder moved or no longer holds game data is replaced: removing a link never touches
 * the folder it pointed to. A real folder at `target` is left alone and reported as `blocked`.
 */
export type GameDataLink =
  | { status: "using"; source: string }
  | { status: "linked" | "relinked" | "blocked"; found: string }
  | { status: "missing" };

export function linkGameData(target: string, candidates: readonly (string | undefined)[]): GameDataLink {
  // lstat sees the link itself; existsSync follows it and reports a dangling link as absent.
  const entry = lstatSync(target, { throwIfNoEntry: false });
  if (validGameData(target)) return { status: "using", source: entry?.isSymbolicLink() ? readlinkSync(target) : target };
  const found = candidates.filter((dir): dir is string => !!dir).map((dir) => resolve(dir)).find(validGameData);
  if (!found) return { status: "missing" };
  if (entry && !entry.isSymbolicLink()) return { status: "blocked", found };
  if (entry) unlinkSync(target);
  symlinkSync(found, target, "junction");
  return { status: entry ? "relinked" : "linked", found };
}
