// What the play page needs before it opens the game: the server it joins (server.json, from Outpost), the address of
// the bridge to it, and the player's name. Kept free of the DOM so it is unit tested.
import { guestNick } from "@outpost/protocol";
import { z } from "zod";
import type { GameServerInfo } from "@/components/game/GameScreen";

/** server.json: apps/outpost/src/web/play.ts PlayServer. */
const PlayServer = z.object({
  name: z.string(),
  map: z.string(),
  players: z.number().int().nonnegative(),
  slots: z.number().int().positive(),
  amxx: z.boolean(),
});

export type ServerLoad = { kind: "ready"; server: GameServerInfo } | { kind: "offline"; message: string };

const OFFLINE = "The server isn't running. Start it on Outpost's page, then try again.";

/** The server to join, from server.json beside the page, or why there is none. */
export async function loadServer(get: (url: string) => Promise<Response>): Promise<ServerLoad> {
  let res: Response;
  try {
    res = await get("server.json");
  } catch {
    return { kind: "offline", message: "Outpost didn't answer. Check that its container is running." };
  }
  if (res.status === 503) return { kind: "offline", message: OFFLINE };
  const parsed = res.ok ? PlayServer.safeParse(await res.json().catch(() => null)) : undefined;
  if (!parsed?.success)
    return { kind: "offline", message: `Outpost couldn't say which server to join (${res.status}).` };
  // One Outpost runs one server, and the browser keeps the admin secret per origin anyway.
  return { kind: "ready", server: { id: "outpost", region: "Outpost", ...parsed.data } };
}

/** The bridge's WebSocket address, beside the page: ws:// or wss:// as the page was loaded. */
export function socketUrl(page: string): string {
  const url = new URL("socket", page);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.search = "";
  url.hash = "";
  return url.href;
}

const NAME_KEY = "outpost.play.name";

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
