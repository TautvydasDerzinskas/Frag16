// Frag16 Server's map rotation plugin sends reliable console TextMsg lines. Never interpret
// player chat, names or engine output as an instruction to disconnect.
import { consoleText, type TextMsg } from "./chat";
import type { MatchStore } from "./store";

export type RotationNotice = { map: string; lastRound: boolean; at: number };
export const MAP_TILE_MS = 5000;

export function takeRotation(
  store: MatchStore,
  message: TextMsg,
  change: (map: string) => void,
  now = Date.now(),
): boolean {
  const line = consoleText(message);
  if (!line?.startsWith("[frag16-map] ")) return true;
  if (line === "[frag16-map] clear") {
    store.update((s) => ({ ...s, rotation: null }));
    return false;
  }
  const match = /^\[frag16-map\] (last|soon|change) ([A-Za-z0-9_][A-Za-z0-9_.-]{0,30})$/.exec(line);
  if (!match) return true;
  const map = match[2]!;
  if (match[1] === "change") {
    // TextMsg runs inside the engine. Let it return before executing a command.
    queueMicrotask(() => change(map));
  } else {
    store.update((s) => ({ ...s, rotation: { map, lastRound: match[1] === "last", at: now } }));
  }
  return false;
}
