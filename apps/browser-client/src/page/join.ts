// What the play page reads before it opens the game: the server it joins (?server=<ip>:<port>, from the server list's
// Play menu), the service that links it there (play.frag16.com, named in the page's own <meta> at build time, never
// by the address: a link that named another service would hand it the player's secrets), and the server as it is now.
// Free of the DOM, so it's unit tested.
import type { GameServerInfo } from "@/components/game/GameScreen";
import type { SlotCount } from "../../../web/lib/game/slotWait";
import { formatServerAddress, parseServerAddress, PlayError, PlayServer, serverPath } from "../contract";

/** The service's address in the page: `<meta name="frag16-service" content="https://play.frag16.com">`. */
export const SERVICE_META = "frag16-service";

export type JoinPlace = {
  /** The server, as `ip:port`. */
  address: string;
  /** The server's part of the service, ending in /: server.json, content/ and socket are under it. */
  base: string;
  socket: string;
};

/** Where the page's server is on the service at `service`, from the page's query; undefined without a server. */
export function joinPlace(search: string, service: string): JoinPlace | undefined {
  const address = parseServerAddress(new URLSearchParams(search).get("server") ?? "");
  if (!address) return undefined;
  const base = new URL(serverPath(address), service).href;
  const socket = new URL("socket", base);
  socket.protocol = socket.protocol === "https:" ? "wss:" : "ws:";
  return { address: formatServerAddress(address), base, socket: socket.href };
}

export type ServerLoad = { kind: "ready"; server: GameServerInfo } | { kind: "offline"; message: string };

type Get = (url: string, init: RequestInit) => Promise<Response>;

const UNREACHABLE = "Web play didn't answer. It may be restarting: try again in a minute.";

/** The server to join, from the service, or why there is none. */
export async function loadServer(get: Get, place: JoinPlace, signal?: AbortSignal): Promise<ServerLoad> {
  let res: Response;
  try {
    res = await get(`${place.base}server.json`, { cache: "no-store", ...(signal ? { signal } : {}) });
  } catch {
    return { kind: "offline", message: UNREACHABLE };
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const said = PlayError.safeParse(body);
    return {
      kind: "offline",
      message: said.success ? said.data.error : `Web play couldn't load the server (${res.status}).`,
    };
  }
  const parsed = PlayServer.safeParse(body);
  if (!parsed.success) return { kind: "offline", message: "Web play's answer about the server didn't make sense." };
  const { name, map, players, slots, country } = parsed.data;
  // The browser keeps its admin secret per server by its address, as Frag16's game client does.
  return { kind: "ready", server: { id: place.address, name, map, players, slots, region: country, amxx: false } };
}

/** The server's players and map now, for waiting out a full server; null when web play can't say. */
export async function countPlayers(get: Get, place: JoinPlace, signal: AbortSignal): Promise<SlotCount | null> {
  const load = await loadServer(get, place, signal);
  if (load.kind === "offline") return null;
  const { players, slots, map } = load.server;
  return { players, slots, map };
}

/** Where the site's Downloads page is, for the Esc menu's word about the desktop app. */
export const DOWNLOADS = "/downloads/";

/**
 * The link the Esc menu's Copy invite link copies: this page, at `page` (its address without query or hash), for the
 * server at `address`. Anyone opening it joins the same server.
 */
export const inviteLink = (page: string, address: string): string => `${page}?server=${address}`;
