// How the native libraries in Frag16 Server's AMX Mod X bundle are named on each OS, as the code that loads them looks
// them up (native/build.py names them the same way).

export interface LibraryNames {
  /** A shared library's extension. */
  extension: '.dylib' | '.so' | '.dll'
  /** What follows an AMX Mod X module's name: the core looks for <name>_amxx_amd64.so on 64-bit Linux. */
  moduleSuffix: string
  /** The word for this OS at the start of a line in Metamod's plugins.ini. */
  metamod: string
}

const byPlatform: Record<string, LibraryNames> = {
  darwin: { extension: '.dylib', moduleSuffix: '_amxx.dylib', metamod: 'mac' },
  linux: { extension: '.so', moduleSuffix: '_amxx_amd64.so', metamod: 'linux' },
  win32: { extension: '.dll', moduleSuffix: '_amxx.dll', metamod: 'win32' }
}

/** The names for an OS, or undefined for one Frag16 Server has no build for. */
export function libraryNames(platform: string = process.platform): LibraryNames | undefined {
  return byPlatform[platform]
}

function names(): LibraryNames {
  const found = libraryNames()
  if (!found) throw Error('This OS is not supported yet.')
  return found
}

/** A library's file name on this OS: metamod.dylib, metamod.so… */
export const library = (name: string): string => name + names().extension

/** An AMX Mod X module's file name on this OS: csx_amxx.dylib, csx_amxx_amd64.so… */
export const moduleFile = (name: string): string => name + names().moduleSuffix

/** The word for this OS in Metamod's plugins.ini. */
export const metamodPlatform = (): string => names().metamod
