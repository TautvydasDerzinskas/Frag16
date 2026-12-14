// Which map the engine loads. It never prints the map's name, but it opens the map's BSP to load it, on joining and at
// every map change, through Emscripten's file system, where the page can see it. It opens BSPs to read at other times
// too: it reads every map it holds to list them, for the console's map name completion and the menu's map list. So the
// watcher reports each open, and its user tells a load from those by when it comes (session.ts).

/** The bits of open()'s flags that say how a file is opened (O_ACCMODE): 0 is to read it only. */
const ACCESS_MODE = 3;

/** The map `path` is the BSP of (`maps/<name>.bsp` in any game folder) when the engine opens it to read it. */
export function mapOfOpen(path: unknown, flags: unknown): string | undefined {
  const reading = flags === "r" || (typeof flags === "number" && (flags & ACCESS_MODE) === 0);
  if (!reading || typeof path !== "string") return undefined;
  return /(?:^|\/)maps\/([^/]+)\.bsp$/i.exec(path)?.[1]?.toLowerCase();
}

/** The part of Emscripten's file system the engine opens files through. */
export type OpeningFS = { open: (path: string, flags: unknown, mode?: number) => unknown };

/**
 * Calls `onOpen` with the map's name each time the engine opens a map's BSP to read it, once the file is open; the
 * engine can open one more than once while loading it. `onOpen` runs inside the engine's call, so it must not call
 * back into the engine (a console command, say): it can queue that for when the call is over. Returns a function that
 * stops watching.
 */
export function watchMapLoads(fs: OpeningFS, onOpen: (map: string) => void): () => void {
  const open = fs.open;
  fs.open = (path, flags, mode) => {
    // A file that isn't there throws, as without us, and isn't a map being opened.
    const stream = open.call(fs, path, flags, mode);
    const map = mapOfOpen(path, flags);
    if (map) onOpen(map);
    return stream;
  };
  return () => {
    fs.open = open;
  };
}
