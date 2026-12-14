// Whether a folder holds Valve's game data. A module with nothing but Node's own imports, so SteamCMD's runner
// (steam.ts) and Frag16's game client can check a folder without loading the rest of the launch code.
import fs from 'node:fs'
import path from 'node:path'

/** Files that show a folder holds Half-Life's and Counter-Strike's game data. */
export const gameFiles: readonly string[] = ['valve/gfx.wad', 'cstrike/liblist.gam']

export const isFile = (file: string): boolean => !!fs.statSync(file, { throwIfNoEntry: false })?.isFile()

/** The folder holds valve and cstrike. */
export const hasGameData = (folder: string): boolean =>
  !!folder && gameFiles.every(file => isFile(path.join(folder, file)))
