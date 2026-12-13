// Player names, pings and which player is us, from the game's client module. Scores and teams come from the
// server's messages instead (see lib/game/match).
import { type EngineRuntime, heap, readCString, symbol } from "./runtime";

/** hud_player_info_t: char *name; short ping; byte thisplayer, spectator, packetloss; char *model; … (32 bytes). */
const INFO_SIZE = 32;
export const MAX_PLAYERS = 32;

export type PlayerInfo = {
  index: number;
  name: string;
  ping: number;
  loss: number;
  me: boolean;
  spectator: boolean;
  /** The player model the player wears (its folder under models/player, like "sas" or a plugin's "zombie_source"); "" if unknown. */
  model: string;
};

/** Reads the client's player list (`g_PlayerInfoList`) as it stands. Pure, so it is tested on a made-up memory. */
export function readPlayerInfo(bytes: Uint8Array, list: number): PlayerInfo[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const players: PlayerInfo[] = [];
  for (let index = 1; index <= MAX_PLAYERS; index++) {
    const at = list + index * INFO_SIZE;
    const name = readCString(bytes, view.getUint32(at, true), 32);
    if (!name) continue;
    const model = view.getUint32(at + 12, true);
    players.push({
      index,
      name,
      ping: view.getInt16(at + 4, true),
      me: bytes[at + 6] !== 0,
      spectator: bytes[at + 7] !== 0,
      loss: bytes[at + 8]!,
      model: model ? readCString(bytes, model, 64) : "",
    });
  }
  return players;
}

export type PlayerSource = { read(): PlayerInfo[] };

/** Names players as the scoreboard does, reading the list only when something first needs a name. */
export function namer(players: PlayerSource | undefined): (index: number) => string | undefined {
  let info: PlayerInfo[] | undefined;
  return (index) => (info ??= players?.read() ?? []).find((p) => p.index === index)?.name;
}

/**
 * Refreshes the list the way the client's own scoreboard does (CHudScoreboard::GetAllPlayersInfo asks the engine for
 * every player and writes our index into its `this`, so it gets a scratch block) and reads it.
 */
export function playerSource(rt: EngineRuntime): PlayerSource | undefined {
  const list = symbol(rt, "g_PlayerInfoList");
  const refresh = symbol(rt, "_ZN14CHudScoreboard17GetAllPlayersInfoEv");
  if (!list || !refresh) return undefined;
  const update = rt.table.get(refresh) as ((self: number) => void) | null;
  const scratch = rt.exports.malloc(64);
  if (!update || !scratch) return undefined;
  return {
    read() {
      update(scratch);
      return readPlayerInfo(heap(rt), list);
    },
  };
}
