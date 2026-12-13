// Links apps/outpost/server-data to a folder holding Valve's game data. Used by setup.ts; Node standard library only.
import { existsSync, lstatSync, readlinkSync, realpathSync, symlinkSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

/** True when `dir` holds Valve's valve/ and cstrike/ game data. */
export const validGameData = (dir: string | undefined): dir is string =>
  !!dir && existsSync(join(dir, "valve", "gfx.wad")) && existsSync(join(dir, "cstrike", "liblist.gam"));

/**
 * Points `target` at `chosen` when that holds game data, otherwise at the first valid folder in `candidates`.
 * A link at `target` whose folder moved or no longer holds game data is replaced, and so is a working link to
 * another folder when the user chose one: removing a link never touches the folder it pointed to. A real folder at
 * `target` is left alone: used when it holds game data, otherwise reported as `blocked`.
 */
export type GameDataLink =
  | { status: "using"; source: string }
  | { status: "linked" | "relinked" | "blocked"; found: string }
  | { status: "missing" };

export function linkGameData(
  target: string,
  candidates: readonly (string | undefined)[],
  chosen?: string,
): GameDataLink {
  // lstat sees the link itself; existsSync follows it and reports a dangling link as absent.
  const entry = lstatSync(target, { throwIfNoEntry: false });
  const picked = validGameData(chosen) ? resolve(chosen!) : undefined;
  const elsewhere = picked !== undefined && !!entry?.isSymbolicLink() && realpathSync(target) !== realpathSync(picked);
  if (validGameData(target) && !elsewhere)
    return { status: "using", source: entry?.isSymbolicLink() ? readlinkSync(target) : target };
  const found =
    picked ??
    candidates
      .filter((dir): dir is string => !!dir)
      .map((dir) => resolve(dir))
      .find(validGameData);
  if (!found) return { status: "missing" };
  if (entry && !entry.isSymbolicLink()) return { status: "blocked", found };
  if (entry) unlinkSync(target);
  symlinkSync(found, target, "junction");
  return { status: entry ? "relinked" : "linked", found };
}
