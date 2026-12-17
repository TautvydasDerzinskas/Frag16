// A map change mid-match, as the game screen shows it: our loading view over the game while the next map loads, with
// that map's name and picture once the page can tell which it is. The rotation plugin names the target map. Other
// changes use the server's state, read as for a full server's wait.
import { sleepFor, type SlotCount } from "./slotWait";

/** How often the server's state is read while the next map isn't known. */
export const LOOK_EVERY_MS = 1000;
/**
 * How long after the engine reaches the next map's server the state can still name the map before: Frag16 Server
 * reads the game server every 2 s. After that a read names the map now, even one the same as before (a restart).
 */
export const STALE_MS = 2500;
/** Reads stop after this long without an answer: the state may not be readable at all (a server that stopped). */
export const GIVE_UP_MS = 60_000;

/**
 * The next map from a read of the server's state, once it can be trusted: at once when it names another map than
 * `previous`, and any map from STALE_MS after the engine connected to the next one (`connectedAt`). Null until then.
 */
export function nextMap(count: SlotCount | null, previous: string, connectedAt: number | null, now: number) {
  const map = count?.map;
  if (!map) return null;
  if (map !== previous) return map;
  return connectedAt !== null && now - connectedAt >= STALE_MS ? map : null;
}

/** Let the server switch maps while the client installs the next map's files. The session's
 * stall watch aborts this wait if the server never reports the announced map. */
export async function waitForRotation(
  map: string,
  files: Promise<void>,
  look: ((signal: AbortSignal) => Promise<SlotCount | null>) | undefined,
  signal: AbortSignal,
): Promise<void> {
  await Promise.all([sleepFor(7000, signal), files]);
  signal.throwIfAborted();
  if (!look) return;
  for (;;) {
    const state = await look(signal).catch(() => null);
    signal.throwIfAborted();
    if (state?.map?.toLowerCase() === map.toLowerCase()) return;
    await sleepFor(LOOK_EVERY_MS, signal);
  }
}

export type MapWatch = {
  /** The engine reached the next map's server: from STALE_MS on, the state names the map it runs now. */
  connected: () => void;
  stop: () => void;
};

/**
 * Reads the server's state every LOOK_EVERY_MS until it names the next map (nextMap), then calls `onMap` once. Stops
 * on `stop()`, and after GIVE_UP_MS. One read at a time: a slow one isn't asked again while it runs.
 */
export function watchNextMap(opts: {
  look: (signal: AbortSignal) => Promise<SlotCount | null>;
  previous: string;
  onMap: (map: string) => void;
  now?: () => number;
}): MapWatch {
  const now = opts.now ?? Date.now;
  const started = now();
  const abort = new AbortController();
  let connectedAt: number | null = null;
  let reading = false;
  const stop = () => {
    clearInterval(timer);
    abort.abort();
  };
  const read = async () => {
    if (reading) return;
    if (now() - started >= GIVE_UP_MS) return stop();
    reading = true;
    try {
      const map = nextMap(await opts.look(abort.signal), opts.previous, connectedAt, now());
      if (map && !abort.signal.aborted) {
        stop();
        opts.onMap(map);
      }
    } catch {
      // Unreadable this time: the next read tries again.
    } finally {
      reading = false;
    }
  };
  const timer = setInterval(() => void read(), LOOK_EVERY_MS);
  void read();
  return {
    connected: () => {
      connectedAt ??= now();
    },
    stop,
  };
}

/**
 * While the next map loads, a key pressed reaches neither the engine, where Esc would open its own menu and ~ its
 * console, nor our in-game screens. Key ups still reach the engine, so a key held as the map changed is let go. Our
 * loading view's own buttons still work: Tab, Enter and Space do what they do by default.
 */
export function holdKey(event: Pick<Event, "type" | "stopImmediatePropagation">): void {
  if (event.type !== "keyup") event.stopImmediatePropagation();
}

/**
 * While the first map loads, Esc reaches the engine under our loading view no more than on a map change: it would open
 * the engine's own menu, which would still be open once the game shows. In full screen the page keeps Esc
 * (lib/game/fullscreen), so the browser no longer takes it first. Holding it down still leaves full screen.
 */
export function holdEsc(
  event: Pick<KeyboardEvent, "code" | "type" | "preventDefault" | "stopImmediatePropagation">,
): void {
  if (event.code !== "Escape" || event.type === "keyup") return;
  event.preventDefault();
  event.stopImmediatePropagation();
}
