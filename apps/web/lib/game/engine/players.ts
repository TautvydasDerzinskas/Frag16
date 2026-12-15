// Player names, pings and which player is us, from the game's client module. Scores and teams come from the
// server's messages instead (see lib/game/match).
import { type EngineRuntime, heap, readCString, symbol } from "./runtime";
import { COUNTRIES, COUNTRY_KEY } from "../country";

/** hud_player_info_t: char *name; short ping; byte thisplayer, spectator, packetloss; char *model; … (32 bytes). */
const INFO_SIZE = 32;
export const MAX_PLAYERS = 32;

export type PlayerInfo = {
  index: number;
  name: string;
  /** In milliseconds. The server sends pings only while the score button is held (match/scoreButton.ts); 0 before. */
  ping: number;
  loss: number;
  me: boolean;
  spectator: boolean;
  /** The player model the player wears (its folder under models/player, like "sas" or a plugin's "zombie_source"); "" if unknown. */
  model: string;
  /** Whether the server says the player is a bot (their "*bot" user info key, which YaPB sets). */
  bot: boolean;
  /** Validated public flag, read only for the scoreboard. */
  country?: string;
};

/** Whether the player in a slot (1 to MAX_PLAYERS) is a bot. */
export type BotCheck = (index: number) => boolean;

const noBots: BotCheck = () => false;

/** Reads the client's player list (`g_PlayerInfoList`) as it stands. Pure, so it is tested on a made-up memory. */
export function readPlayerInfo(bytes: Uint8Array, list: number, isBot: BotCheck = noBots): PlayerInfo[] {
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
      bot: false,
    });
  }
  // Asked once the list is read: a call into the engine comes after the last look at `bytes`.
  for (const player of players) player.bot = isBot(player.index);
  return players;
}

/**
 * Where PlayerInfo_ValueForKey sits in the engine's functions as the client keeps them (`gEngfuncs`, a
 * cl_enginefunc_t of 4-byte pointers): the 93rd (engine/cdll_int.h). The client's own scoreboard calls it there with
 * "*bot" (CHudScoreboard::DrawPlayers loads gEngfuncs at offset 368 in cs16-client 0.1.2).
 */
export const VALUE_FOR_KEY_AT = 92 * 4;
const BOT_KEY = "*bot";

/** Whether a "*bot" value says yes, as the client reads it (atoi above 0). Pure. */
export const saysBot = (value: string): boolean => Number.parseInt(value, 10) > 0;

/** Ask through the client's copy of the engine functions, as the client's own scoreboard does. */
function playerKey(rt: EngineRuntime, name: string) {
  const funcs = symbol(rt, "gEngfuncs");
  if (!funcs) return undefined;
  // The key stays in the engine's memory for the page's life, like the scratch block below.
  const key = rt.exports.malloc(name.length + 1);
  if (!key) return undefined;
  heap(rt).set(new TextEncoder().encode(`${name}\0`), key);
  return (index: number) => {
    // 0 until the engine has handed the client its functions.
    const slot = new DataView(rt.memory.buffer).getUint32(funcs + VALUE_FOR_KEY_AT, true);
    const valueForKey = slot ? (rt.table.get(slot) as ((player: number, key: number) => number) | null) : null;
    // NULL for an empty slot, "" for a player without the key.
    const value = valueForKey?.(index, key) ?? 0;
    return readCString(heap(rt), value, 16);
  };
}

export function botCheck(rt: EngineRuntime): BotCheck | undefined {
  const get = playerKey(rt, BOT_KEY);
  return get && ((index) => saysBot(get(index)));
}

export function countryReader(rt: EngineRuntime) {
  const get = playerKey(rt, COUNTRY_KEY);
  return (index: number) => {
    const code = get?.(index);
    return code && COUNTRIES.has(code) ? code : undefined;
  };
}

export type PlayerSource = { read(options?: { flags: boolean }): PlayerInfo[] };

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
  const isBot = botCheck(rt) ?? noBots;
  const country = countryReader(rt);
  return {
    read(options) {
      update(scratch);
      const roster = readPlayerInfo(heap(rt), list, isBot);
      if (options?.flags) {
        for (const player of roster) if (!player.bot) player.country = country(player.index);
      }
      return roster;
    },
  };
}
