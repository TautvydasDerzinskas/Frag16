// Invite links name a game address only. The site's own registry supplies the connection destination.
import { type ListedMode, servicePath, REGISTRY_PATH, ServerList } from "@frag16/protocol";
import type { GameServerInfo } from "@/components/game/GameScreen";
import type { SlotCount } from "../../../web/lib/game/slotWait";
import { formatServerAddress, parseServerAddress, PlayServer } from "../contract";

export type JoinPlace = {
  address: string;
  port: number;
  country: string | null;
  mode: ListedMode;
  base: string;
  fingerprints: string[];
};

export async function joinPlace(search: string, get: Get, local = false): Promise<JoinPlace | undefined> {
  const target = parseServerAddress(new URLSearchParams(search).get("server") ?? "");
  if (!target) return undefined;
  const address = formatServerAddress(target);
  const response = await get(REGISTRY_PATH, { cache: "no-store", redirect: "error" });
  if (!response.ok) return undefined;
  const list = ServerList.parse(await response.json());
  const entry = list.servers.find((s) => s.address === address);
  if (!entry?.servicePort || !entry.fingerprints?.length || target.port === entry.servicePort) return undefined;
  if (target.host.startsWith("127.") && !(local && target.host === "127.0.0.1")) return undefined;
  const base = `https://${target.host}:${entry.servicePort}${servicePath(target.port)}`;
  return {
    address,
    port: target.port,
    country: entry.country,
    mode: entry.mode,
    base,
    fingerprints: entry.fingerprints,
  };
}

export type ServerLoad = { kind: "ready"; server: GameServerInfo } | { kind: "offline"; message: string };

type Get = (url: string, init: RequestInit) => Promise<Response>;

const UNREACHABLE = "The game server didn't answer. Try again in a minute.";

/** The server to join, from its host, or why there is none. */
export async function loadServer(get: Get, place: JoinPlace, signal?: AbortSignal): Promise<ServerLoad> {
  let res: Response;
  try {
    res = await get(`${place.base}server.json`, {
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      ...(signal ? { signal } : {}),
    });
  } catch {
    return { kind: "offline", message: UNREACHABLE };
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) return { kind: "offline", message: `Web play couldn't load the server (${res.status}).` };
  const parsed = PlayServer.safeParse(body);
  if (!parsed.success || parsed.data.port !== place.port)
    return { kind: "offline", message: "The game server sent an unexpected reply." };
  const { name, map, players, slots, amxx, mode } = parsed.data;
  return {
    kind: "ready",
    server: { id: place.address, name, map, players, slots, region: place.country, amxx, mode: mode ?? place.mode },
  };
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
