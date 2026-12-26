// Asking a game server about itself over UDP, as a game's server browser does (A2S_INFO and A2S_PLAYER, which Xash3D
// answers): its name, map and players, and how long the answer took, which the list shows as its ping. The browser
// can't send UDP, which is why frag16.com's list shows no ping; the client can. The packets are read by Frag16
// Server's own parsers (apps/server/src/games/cs16/query.ts).
import dgram from "node:dgram";
import { parseInfo, parsePlayers } from "../../../server/src/games/cs16/query.ts";

export type Probe = {
  /** Round trip of the first answer, in milliseconds. */
  ping: number;
  name: string;
  map: string;
  players: number;
  slots: number;
  bots: number;
};

export type ProbedPlayer = { name: string; score: number; seconds: number };

const INFO = Buffer.from("\xff\xff\xff\xffTSource Engine Query\0", "latin1");
const PLAYERS = Buffer.from("ffffffff55", "hex");
/** How long a server has to answer, in milliseconds. */
export const PROBE_TIMEOUT = 1500;

/**
 * Sends `prefix` + `initial` to the server and resolves with the first answer `parse` reads, and the round trip of the
 * first answer of any kind. A challenge (`A` and four bytes) is answered once, with `prefix` + the challenge.
 */
function exchange<T>(
  host: string,
  port: number,
  prefix: Buffer,
  initial: Buffer,
  parse: (packet: Buffer) => T | undefined,
  timeout: number,
): Promise<{ value: T; ping: number } | undefined> {
  return new Promise((resolve) => {
    const socket = dgram.createSocket("udp4");
    let sent = 0;
    let ping: number | undefined;
    let challenged = false;
    const timer = setTimeout(() => finish(), timeout);
    function finish(answer?: { value: T; ping: number }) {
      clearTimeout(timer);
      socket.close();
      resolve(answer);
    }
    socket.on("error", () => finish());
    socket.on("message", (packet) => {
      ping ??= performance.now() - sent;
      if (!challenged && packet.length === 9 && packet.readInt32LE(0) === -1 && packet[4] === 0x41) {
        challenged = true;
        socket.send(Buffer.concat([prefix, packet.subarray(5)]));
        return;
      }
      const value = parse(packet);
      if (value !== undefined) finish({ value, ping: Math.round(ping) });
    });
    // A connected socket takes datagrams from that server alone.
    socket.connect(port, host, () => {
      sent = performance.now();
      socket.send(Buffer.concat([prefix, initial]));
    });
  });
}

/** The server's name, map and players, and its ping; undefined when it doesn't answer as a CS 1.6 server in time. */
export async function probe(host: string, port: number, timeout = PROBE_TIMEOUT): Promise<Probe | undefined> {
  const answer = await exchange(host, port, INFO, Buffer.alloc(0), parseInfo, timeout);
  if (!answer) return undefined;
  const { name, map, players, slots, bots = 0 } = answer.value;
  return { ping: answer.ping, name, map, players, slots, bots };
}

/** Who's on the server, with their scores and time in it; undefined when it doesn't answer in time. */
export async function probePlayers(
  host: string,
  port: number,
  timeout = PROBE_TIMEOUT,
): Promise<ProbedPlayer[] | undefined> {
  const answer = await exchange(host, port, PLAYERS, Buffer.alloc(4, 255), parsePlayers, timeout);
  return answer?.value.map(({ name, score, seconds }) => ({ name, score, seconds }));
}

/** Runs `task` over `items`, at most `limit` at once, keeping their order. */
export async function inTurns<T, R>(items: readonly T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
  // Filled by index as tasks finish: every index gets its result.
  const results: R[] = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
