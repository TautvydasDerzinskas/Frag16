// The server list's logic, kept apart from the page: which servers show, in what order, and the text each row
// carries. The page renders what these return.
import type { ListedMode, ListedServer } from "@frag16/protocol";

export type Filters = { query: string; hideEmpty: boolean; hideFull: boolean };

/** Each mode's name on the list; "unknown" is a server that sent no mode, or one newer than this page. */
export const MODES: Record<ListedMode, string> = {
  classic: "Classic",
  zombie: "Zombie Plague",
  war3: "Warcraft 3",
  unknown: "Other mode",
};

/** People playing: the players the server counts, less its bots. */
export const people = (server: ListedServer): number => Math.max(0, server.players - server.bots);

export const isFull = (server: ListedServer): boolean => server.players >= server.slots;

/** The servers that match, most people first, then most players, then by name. */
export function visible(servers: readonly ListedServer[], filters: Filters): ListedServer[] {
  const words = filters.query.toLowerCase().split(/\s+/).filter(Boolean);
  return servers
    .filter((server) => {
      if (filters.hideEmpty && people(server) === 0) return false;
      if (filters.hideFull && isFull(server)) return false;
      const text = `${server.name} ${server.map} ${MODES[server.mode]} ${server.address}`.toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .sort(
      (a, b) =>
        people(b) - people(a) || b.players - a.players || a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
    );
}

/** "10 / 16", or "3 + 2 bots / 16" when bots play. */
export function playersText(server: ListedServer): string {
  const bots = Math.min(server.bots, server.players);
  const count = bots > 0 ? `${server.players - bots} + ${bots} bot${bots === 1 ? "" : "s"}` : `${server.players}`;
  return `${count} / ${server.slots}`;
}

/** How full the server is, 0 to 100, for its capacity bar. */
export function fill(server: ListedServer): number {
  if (server.slots <= 0) return 0;
  return Math.round(Math.min(1, Math.max(0, server.players / server.slots)) * 100);
}

/** Servers and people across the list, for the status bar. */
export function totals(servers: readonly ListedServer[]): { servers: number; people: number } {
  return { servers: servers.length, people: servers.reduce((sum, server) => sum + people(server), 0) };
}

/** "just now", "40 s ago", "3 min ago" or "2 h ago". */
export function ago(then: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  if (seconds < 10) return "just now";
  if (seconds < 60) return `${seconds} s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  return `${Math.floor(seconds / 3600)} h ago`;
}

/** "1 server" or "3 servers". */
export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
