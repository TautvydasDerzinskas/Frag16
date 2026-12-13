// What the play page needs before it opens the game: the server it joins (server.json, from Frag16 Server), the
// address of the bridge to it, and the player's name and setup. Kept free of the DOM so it is unit tested.
import { guestNick } from "@frag16/protocol";
import { z } from "zod";
import type { GameServerInfo } from "@/components/game/GameScreen";
import { adminKeyName } from "../../../web/lib/game/adminKey";
import { type PlaySetup, readSetup, writeSetup } from "../../../web/lib/game/setup/setup";
import { DEFAULT_SPRAY } from "../../../web/lib/game/setup/spray";

/** server.json: apps/server/src/web/play.ts PlayServer. */
const PlayServer = z.object({
  name: z.string(),
  map: z.string(),
  players: z.number().int().nonnegative(),
  slots: z.number().int().positive(),
  amxx: z.boolean(),
});

export type ServerLoad = { kind: "ready"; server: GameServerInfo } | { kind: "offline"; message: string };

/** The one server this page joins, as GameScreen keys what it keeps per server (its admin secret). */
const SERVER_ID = "server";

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
  return { kind: "ready", server: { id: SERVER_ID, region: "Frag16 Server", ...parsed.data } };
}

/** The bridge's WebSocket address, beside the page: ws:// or wss:// as the page was loaded. */
export function socketUrl(page: string): string {
  const url = new URL("socket", page);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.search = "";
  url.hash = "";
  return url.href;
}

const NAME_KEY = "frag16.play.name";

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

const SETUP_KEY = "frag16.play.setup";
const PICTURE_KEY = "frag16.play.spray";
/** A 128 by 128 PNG is a few dozen kilobytes; anything far bigger wasn't written by this page. */
const PICTURE_MAX = 400_000;

/** The setup window's choices from last time (lib/game/setup), with the player's name. */
export function loadSetup(storage: Storage | null): { setup: PlaySetup; picture: string | null } {
  const setup = readSetup(storage, SETUP_KEY, playerName(storage));
  let picture: string | null = null;
  try {
    picture = storage?.getItem(PICTURE_KEY) ?? null;
  } catch {
    // Refused storage: no picture kept.
  }
  const usable = picture !== null && picture.startsWith("data:image/png;base64,") && picture.length <= PICTURE_MAX;
  // A picture spray without its picture falls back to the default spray.
  const spray = setup.spray.kind === "picture" && !usable ? DEFAULT_SPRAY : setup.spray;
  return { setup: { ...setup, spray }, picture: usable ? picture : null };
}

/** Keeps what the player chose for next time: the name, the setup and their own spray picture. */
export function saveSetup(storage: Storage | null, setup: PlaySetup, picture: string | null): void {
  writeSetup(storage, SETUP_KEY, setup);
  try {
    storage?.setItem(NAME_KEY, setup.name);
    if (picture) storage?.setItem(PICTURE_KEY, picture);
    else storage?.removeItem(PICTURE_KEY);
  } catch {
    // A full or refused storage only means choosing again next time.
  }
}
