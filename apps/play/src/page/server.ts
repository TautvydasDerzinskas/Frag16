// What the play page needs before it opens the game: the server it joins (server.json, from Frag16 Server), the
// address of the bridge to it, and what the page kept in the browser before player profiles (profiles.ts makes the
// first profile from it). Kept free of the DOM so it is unit tested.
import { guestNick } from "@frag16/protocol";
import { z } from "zod";
import type { GameServerInfo } from "@/components/game/GameScreen";
import { adminKeyName } from "../../../web/lib/game/adminKey";
import { usablePicture } from "../../../web/lib/game/setup/profileStore";
import { type PlaySetup, readSetup } from "../../../web/lib/game/setup/setup";
import type { SlotCount } from "../../../web/lib/game/slotWait";
import { DEFAULT_SPRAY } from "../../../web/lib/game/setup/spray";

/** server.json: apps/server/src/web/play.ts PlayServer. */
const PlayServer = z.object({
  name: z.string(),
  map: z.string(),
  players: z.number().int().nonnegative(),
  slots: z.number().int().positive(),
  next: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,32}$/)
    .optional(),
  until: z.number().int().positive().optional(),
  amxx: z.boolean(),
});

export type ServerLoad = { kind: "ready"; server: GameServerInfo } | { kind: "offline"; message: string };

/** The one server this page joins, as GameScreen keys what it keeps per server (its admin secret). */
export const SERVER_ID = "server";

const OFFLINE = "The server isn't running. Start it on Frag16 Server's page, then try again.";

/** The server to join, from server.json beside the page, or why there is none. */
export async function loadServer(get: (url: string) => Promise<Response>): Promise<ServerLoad> {
  let res: Response;
  try {
    res = await get("server.json");
  } catch {
    return { kind: "offline", message: "Frag16 Server didn't answer. Check that its container is running." };
  }
  if (res.status === 503) return { kind: "offline", message: OFFLINE };
  const parsed = res.ok ? PlayServer.safeParse(await res.json().catch(() => null)) : undefined;
  if (!parsed?.success)
    return { kind: "offline", message: `Frag16 Server couldn't say which server to join (${res.status}).` };
  // One Frag16 Server runs one server, and the browser keeps the admin secret per origin anyway.
  return {
    kind: "ready",
    server: {
      id: SERVER_ID,
      region: "Frag16 Server",
      ...parsed.data,
      ...(parsed.data.next ? { next: parsed.data.next } : {}),
      ...(parsed.data.until ? { until: parsed.data.until } : {}),
    },
  };
}

/**
 * The server's player count and map now, for waiting out a full server: Frag16 Server refreshes server.json from the
 * game server every 2 s, so reading it asks the game server nothing. Null when it can't say (stopped, unreachable).
 */
export async function countPlayers(
  get: (url: string, init: RequestInit) => Promise<Response>,
  signal: AbortSignal,
): Promise<SlotCount | null> {
  const load = await loadServer((url) => get(url, { cache: "no-store", signal }));
  if (load.kind === "offline") return null;
  const { players, slots, map, next, until } = load.server;
  return { players, slots, map, ...(next ? { next } : {}), ...(until ? { until } : {}) };
}

/** The bridge's WebSocket address, beside the page: ws:// or wss:// as the page was loaded. */
export function socketUrl(page: string): string {
  const url = new URL("socket", page);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.search = "";
  url.hash = "";
  return url.href;
}

export const NAME_KEY = "frag16.play.name";

/** What the page kept in the browser while Frag16 Server was called Outpost, and where it keeps it now. */
const LEGACY_KEYS: readonly (readonly [string, string])[] = [
  ["outpost.play.name", NAME_KEY],
  ["outpost.adminKey.outpost", adminKeyName(SERVER_ID)],
];

/**
 * Moves the player's name and admin secret from Outpost's keys to the new ones, so the player keeps their name and the
 * server still knows them as its admin. A key the page has already set under the new name stays.
 */
export function renameLegacyKeys(storage: Storage | null): void {
  for (const [from, to] of LEGACY_KEYS) {
    try {
      const value = storage?.getItem(from);
      if (value == null) continue;
      if (storage!.getItem(to) === null) storage!.setItem(to, value);
      storage!.removeItem(from);
    } catch {
      // Refused storage: nothing was kept to move.
    }
  }
}

/** The player's name: the one this browser was given before, or a new guest name it keeps. */
export function playerName(storage: Storage | null, random: () => number = Math.random): string {
  const kept = storage?.getItem(NAME_KEY);
  if (kept) return kept;
  const name = guestNick(random);
  try {
    storage?.setItem(NAME_KEY, name);
  } catch {
    // A full or refused storage only means a new name next time.
  }
  return name;
}

export const SETUP_KEY = "frag16.play.setup";
export const PICTURE_KEY = "frag16.play.spray";

/** The one setup the page kept before player profiles (lib/game/setup), with the player's name. */
export function loadSetup(
  storage: Storage | null,
  random: () => number = Math.random,
): { setup: PlaySetup; picture: string | null } {
  const setup = readSetup(storage, SETUP_KEY, playerName(storage, random));
  let picture: string | null = null;
  try {
    picture = storage?.getItem(PICTURE_KEY) ?? null;
  } catch {
    // Refused storage: no picture kept.
  }
  const usable = usablePicture(picture);
  // A picture spray without its picture falls back to the default spray.
  const spray = setup.spray.kind === "picture" && !usable ? DEFAULT_SPRAY : setup.spray;
  return { setup: { ...setup, spray }, picture: usable ? picture : null };
}
