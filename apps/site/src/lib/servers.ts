// The server list's logic, kept apart from the page: which servers show, in what order, the text each row carries,
// and the view the page's address keeps. The page renders what these return (design/server-list-modes.html, A).
import type { ListedMode, ListedServer } from "@frag16/protocol";

/** Each mode's name on the list, in the list's mode order; "unknown" is a server that sent no mode, or a newer one. */
export const MODES: Record<ListedMode, string> = {
  classic: "Classic",
  zombie: "Zombie Plague",
  war3: "Warcraft 3",
  csdm: "CSDM",
  gungame: "GunGame",
  unknown: "Other mode",
};
const MODE_ORDER = Object.keys(MODES) as ListedMode[];

export type ModeFilter = ListedMode | "all";
export type Filters = { query: string; hideEmpty: boolean; hideFull: boolean; mode: ModeFilter };

export type SortKey = "players" | "name" | "mode" | "map";
export type SortDir = "asc" | "desc";
export type Sort = { key: SortKey; dir: SortDir };
/** What each sort is called in the phone's drop-down, and the direction it starts in. */
export const SORTS: Record<SortKey, { label: string; dir: SortDir }> = {
  players: { label: "Most players", dir: "desc" },
  name: { label: "Name", dir: "asc" },
  mode: { label: "Mode", dir: "asc" },
  map: { label: "Map", dir: "asc" },
};
export const DEFAULT_SORT: Sort = { key: "players", dir: "desc" };

/** What the page's address keeps: the mode filter and the sort, so a filtered list can be shared. */
export type View = { mode: ModeFilter; sort: Sort };

/** People playing: the players the server counts, less its bots. */
export const people = (server: ListedServer): number => Math.max(0, server.players - server.bots);

export const isFull = (server: ListedServer): boolean => server.players >= server.slots;

const COMPARE: Record<SortKey, (a: ListedServer, b: ListedServer) => number> = {
  players: (a, b) => people(a) - people(b) || a.players - b.players,
  name: (a, b) => a.name.localeCompare(b.name),
  mode: (a, b) => MODE_ORDER.indexOf(a.mode) - MODE_ORDER.indexOf(b.mode),
  map: (a, b) => a.map.localeCompare(b.map),
};

/** The servers the search and the boxes let through, before the mode filter. */
function matching(servers: readonly ListedServer[], filters: Filters): ListedServer[] {
  const words = filters.query.toLowerCase().split(/\s+/).filter(Boolean);
  return servers.filter((server) => {
    if (filters.hideEmpty && people(server) === 0) return false;
    if (filters.hideFull && isFull(server)) return false;
    const text = `${server.name} ${server.map} ${MODES[server.mode]} ${server.address}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** The servers that match, in the sort's order; ties go to most people, then most players, then by name. */
export function visible(servers: readonly ListedServer[], filters: Filters, sort: Sort = DEFAULT_SORT): ListedServer[] {
  const sign = sort.dir === "asc" ? 1 : -1;
  return matching(servers, filters)
    .filter((server) => filters.mode === "all" || server.mode === filters.mode)
    .sort(
      (a, b) =>
        sign * COMPARE[sort.key](a, b) ||
        people(b) - people(a) ||
        b.players - a.players ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id),
    );
}

/** The mode drop-down's choices with how many servers each would show: every known mode, and "Other mode" while a
 * server has one or it's chosen. */
export function modeChoices(servers: readonly ListedServer[], filters: Filters): { mode: ModeFilter; count: number }[] {
  const pool = matching(servers, filters);
  const modes = MODE_ORDER.filter(
    (mode) => mode !== "unknown" || filters.mode === mode || servers.some((server) => server.mode === mode),
  );
  return [
    { mode: "all", count: pool.length },
    ...modes.map((mode) => ({ mode, count: pool.filter((server) => server.mode === mode).length })),
  ];
}

/** The sort a header click asks for: the other direction on the current column, or the column's own first. */
export const toggleSort = (sort: Sort, key: SortKey): Sort =>
  sort.key === key ? { key, dir: sort.dir === "asc" ? "desc" : "asc" } : { key, dir: SORTS[key].dir };

export const isModeFilter = (value: string | null | undefined): value is ModeFilter =>
  value === "all" || MODE_ORDER.some((mode) => mode === value);
export const isSortKey = (value: string | null | undefined): value is SortKey =>
  typeof value === "string" && Object.hasOwn(SORTS, value);

/** The view a query string asks for (`?mode=zombie&sort=map&dir=desc`), with the defaults for anything else. */
export function readView(search: string): View {
  const params = new URLSearchParams(search);
  const mode = params.get("mode");
  const key = params.get("sort");
  const dir = params.get("dir");
  const sortKey = isSortKey(key) ? key : DEFAULT_SORT.key;
  return {
    mode: isModeFilter(mode) ? mode : "all",
    sort: { key: sortKey, dir: dir === "asc" || dir === "desc" ? dir : SORTS[sortKey].dir },
  };
}

/** The query string for a view, leaving out the defaults, so the plain list stays /servers/. */
export function viewQuery(view: View): string {
  const params = new URLSearchParams();
  if (view.mode !== "all") params.set("mode", view.mode);
  if (view.sort.key !== DEFAULT_SORT.key) params.set("sort", view.sort.key);
  if (view.sort.dir !== SORTS[view.sort.key].dir) params.set("dir", view.sort.dir);
  const query = params.toString();
  return query ? `?${query}` : "";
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
