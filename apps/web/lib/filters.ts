import type { ServerListing } from "@outpost/protocol";

export type SortKey = "players" | "players-asc" | "name" | "map";
export type Filters = {
  q: string;
  map: string;
  min: number;
  max: number;
  notEmpty: boolean;
  notFull: boolean;
  sort: SortKey;
};

export const DEFAULT_FILTERS: Filters = {
  q: "",
  map: "",
  min: 0,
  max: 64,
  notEmpty: false,
  notFull: false,
  sort: "players",
};
const SORTS: SortKey[] = ["players", "players-asc", "name", "map"];

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const clampInt = (v: string, d: number) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(64, Math.max(0, n)) : d;
};

/** Filters live in the query string, so a filtered list can be shared or bookmarked. */
export function parseFilters(p: Params): Filters {
  const sort = one(p.sort) as SortKey;
  return {
    q: one(p.q).slice(0, 64),
    map: one(p.map).slice(0, 32),
    min: clampInt(one(p.min), DEFAULT_FILTERS.min),
    max: clampInt(one(p.max), DEFAULT_FILTERS.max),
    notEmpty: one(p.notEmpty) === "1",
    notFull: one(p.notFull) === "1",
    sort: SORTS.includes(sort) ? sort : DEFAULT_FILTERS.sort,
  };
}

export function filtersToQuery(f: Filters): string {
  const q = new URLSearchParams();
  if (f.q) q.set("q", f.q);
  if (f.map) q.set("map", f.map);
  if (f.min !== DEFAULT_FILTERS.min) q.set("min", String(f.min));
  if (f.max !== DEFAULT_FILTERS.max) q.set("max", String(f.max));
  if (f.notEmpty) q.set("notEmpty", "1");
  if (f.notFull) q.set("notFull", "1");
  if (f.sort !== DEFAULT_FILTERS.sort) q.set("sort", f.sort);
  const s = q.toString();
  return s ? `?${s}` : "";
}

export function applyFilters(list: ServerListing[], f: Filters): ServerListing[] {
  const q = f.q.trim().toLowerCase();
  const out = list.filter(
    (s) =>
      (!q || s.name.toLowerCase().includes(q)) &&
      (!f.map || s.map === f.map) &&
      s.players >= f.min &&
      s.players <= f.max &&
      (!f.notEmpty || s.players > 0) &&
      (!f.notFull || s.players < s.slots),
  );
  const byName = (a: ServerListing, b: ServerListing) => a.name.localeCompare(b.name);
  const cmp: Record<SortKey, (a: ServerListing, b: ServerListing) => number> = {
    players: (a, b) => b.players - a.players || byName(a, b),
    "players-asc": (a, b) => a.players - b.players || byName(a, b),
    name: byName,
    map: (a, b) => a.map.localeCompare(b.map) || b.players - a.players,
  };
  return out.sort(cmp[f.sort]);
}
