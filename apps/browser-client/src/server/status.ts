// server.json: a listed server as it is now. frag16.com checks each server every 3 minutes, so its map and players may
// be old by the time someone presses Play; the service asks the server itself over UDP (A2S_INFO, as the game client
// does: apps/client a2s.ts) and falls back to the list when it doesn't answer. Players waiting for a slot read it every
// 4 seconds, so one answer serves every reader for 2 seconds: a server is asked at most that often, well within the
// queries it answers one address a second (sv_query_rate_limit).
import type { ListedServer } from "@frag16/protocol";
import type { Probe } from "../../../client/src/main/a2s.ts";
import { formatServerAddress, type PlayServer, type ServerAddress } from "../contract";

/** How long one answer serves, in milliseconds. */
export const STATUS_FRESH_MS = 2000;

type Ask = (host: string, port: number) => Promise<Probe | undefined>;

/** The server as the page shows it: its own answer where it gave one, else what the list says. */
export function playServer(listed: ListedServer, probe: Probe | undefined): PlayServer {
  return {
    address: listed.address,
    name: (probe?.name || listed.name).slice(0, 64),
    map: probe?.map || listed.map,
    players: Math.min(64, probe?.players ?? listed.players),
    slots: Math.min(64, probe?.slots ?? listed.slots),
    mode: listed.mode,
    country: listed.country,
  };
}

export function createStatus({ ask, now = Date.now }: { ask: Ask; now?: () => number }) {
  const answers = new Map<string, { at: number; probe: Promise<Probe | undefined> }>();
  return {
    async of(address: ServerAddress, listed: ListedServer): Promise<PlayServer> {
      const key = formatServerAddress(address);
      let answer = answers.get(key);
      if (!answer || now() - answer.at >= STATUS_FRESH_MS) {
        answer = { at: now(), probe: ask(address.host, address.port).catch(() => undefined) };
        answers.set(key, answer);
        // Old answers go, so the map holds only servers asked about lately.
        for (const [other, { at }] of answers) if (now() - at >= STATUS_FRESH_MS * 30) answers.delete(other);
      }
      return playServer(listed, await answer.probe);
    },
  };
}
