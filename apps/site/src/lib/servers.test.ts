import { REGISTRY_PATH, type ListedServer } from "@frag16/protocol";
import { describe, expect, it } from "vitest";
import {
  ago,
  count,
  fill,
  isFull,
  modeChoices,
  people,
  playersText,
  readView,
  toggleSort,
  totals,
  viewQuery,
  visible,
} from "./servers";
import { LIST_PATH } from "./site";

function server(fields: Partial<ListedServer>): ListedServer {
  return {
    id: "abcdefghjk",
    address: "203.0.113.7:27015",
    country: "LT",
    name: "Frag16 Classic",
    map: "de_dust2",
    players: 0,
    bots: 0,
    slots: 16,
    mode: "classic",
    version: "0.1.0",
    since: 0,
    checkedAt: 0,
    ...fields,
  };
}

const none = { query: "", hideEmpty: false, hideFull: false, mode: "all" } as const;

describe("the server list", () => {
  const busy = server({ id: "busy000000", name: "Busy", players: 12, bots: 2 });
  const bots = server({ id: "bots000000", name: "Bots only", players: 14, bots: 14 });
  const full = server({ id: "full000000", name: "Full house", players: 16, slots: 16, map: "cs_office" });
  const zombie = server({ id: "zomb000000", name: "Night", players: 3, mode: "zombie", map: "zm_ice_attack" });

  it("puts the servers with the most people first, however many bots they have", () => {
    expect(visible([bots, zombie, busy, full], none).map((s) => s.id)).toEqual([
      "full000000",
      "busy000000",
      "zomb000000",
      "bots000000",
    ]);
  });

  it("counts bots apart from people", () => {
    expect(people(busy)).toBe(10);
    expect(people(bots)).toBe(0);
    expect(playersText(busy)).toBe("10 + 2 bots / 16");
    expect(playersText(server({ players: 2, bots: 1 }))).toBe("1 + 1 bot / 16");
    expect(playersText(full)).toBe("16 / 16");
  });

  it("hides empty servers, where only bots play, and full ones", () => {
    expect(visible([bots, busy, full], { ...none, hideEmpty: true }).map((s) => s.name)).toEqual([
      "Full house",
      "Busy",
    ]);
    expect(visible([bots, busy, full], { ...none, hideFull: true }).map((s) => s.name)).toEqual(["Busy", "Bots only"]);
    expect(isFull(full)).toBe(true);
  });

  it("finds servers by every word of the search, in the name, map, mode or address", () => {
    expect(visible([busy, full, zombie], { ...none, query: "office" }).map((s) => s.name)).toEqual(["Full house"]);
    expect(visible([busy, full, zombie], { ...none, query: "  ZOMBIE   ice " }).map((s) => s.name)).toEqual(["Night"]);
    expect(visible([busy, full, zombie], { ...none, query: "203.0.113" })).toHaveLength(3);
    expect(visible([busy, full, zombie], { ...none, query: "dust2 night" })).toEqual([]);
  });

  it("names a mode the list doesn't know as another mode", () => {
    const other = server({ id: "othr000000", name: "Something new", mode: "unknown" });
    expect(visible([busy, other], { ...none, query: "other mode" }).map((s) => s.name)).toEqual(["Something new"]);
  });

  it("shows one mode, and counts each mode's servers for the drop-down", () => {
    const war3 = server({ id: "war3000000", name: "Legends", players: 5, mode: "war3", map: "de_inferno" });
    const all = [busy, bots, zombie, war3];
    expect(visible(all, { ...none, mode: "zombie" }).map((s) => s.name)).toEqual(["Night"]);
    expect(visible(all, { ...none, mode: "classic", hideEmpty: true }).map((s) => s.name)).toEqual(["Busy"]);
    expect(modeChoices(all, { ...none, mode: "zombie" })).toEqual([
      { mode: "all", count: 4 },
      { mode: "classic", count: 2 },
      { mode: "zombie", count: 1 },
      { mode: "war3", count: 1 },
      { mode: "csdm", count: 0 },
      { mode: "gungame", count: 0 },
    ]);
    expect(modeChoices(all, { ...none, query: "night" }).map((c) => c.count)).toEqual([1, 0, 1, 0, 0, 0]);
  });

  it("offers Other mode only while a server has one, or it's chosen", () => {
    const other = server({ id: "othr000000", mode: "unknown" });
    expect(modeChoices([busy], none).map((c) => c.mode)).not.toContain("unknown");
    expect(modeChoices([busy, other], none).at(-1)).toEqual({ mode: "unknown", count: 1 });
    expect(modeChoices([busy], { ...none, mode: "unknown" }).at(-1)).toEqual({ mode: "unknown", count: 0 });
  });

  it("sorts by each column both ways, and keeps most people first among equals", () => {
    const war3 = server({ id: "war3000000", name: "Legends", players: 5, mode: "war3", map: "de_inferno" });
    const all = [busy, bots, zombie, war3, full];
    const names = (key: "players" | "name" | "mode" | "map", dir: "asc" | "desc") =>
      visible(all, none, { key, dir }).map((s) => s.name);
    expect(names("name", "asc")).toEqual(["Bots only", "Busy", "Full house", "Legends", "Night"]);
    expect(names("name", "desc")).toEqual(["Night", "Legends", "Full house", "Busy", "Bots only"]);
    expect(names("mode", "asc")).toEqual(["Full house", "Busy", "Bots only", "Night", "Legends"]);
    expect(names("map", "asc")).toEqual(["Full house", "Busy", "Bots only", "Legends", "Night"]);
    expect(names("players", "asc")).toEqual(["Bots only", "Night", "Legends", "Busy", "Full house"]);
    expect(visible(all, none).map((s) => s.name)).toEqual(names("players", "desc"));
  });

  it("flips a column's direction on a second click, and starts each column its own way", () => {
    expect(toggleSort({ key: "players", dir: "desc" }, "players")).toEqual({ key: "players", dir: "asc" });
    expect(toggleSort({ key: "players", dir: "desc" }, "name")).toEqual({ key: "name", dir: "asc" });
    expect(toggleSort({ key: "name", dir: "asc" }, "players")).toEqual({ key: "players", dir: "desc" });
  });

  it("keeps the mode and the sort in the address, leaving the defaults out", () => {
    const view = { mode: "zombie", sort: { key: "map", dir: "desc" } } as const;
    expect(viewQuery(view)).toBe("?mode=zombie&sort=map&dir=desc");
    expect(readView(viewQuery(view))).toEqual(view);
    expect(viewQuery(readView(""))).toBe("");
    expect(readView("?sort=name")).toEqual({ mode: "all", sort: { key: "name", dir: "asc" } });
    expect(readView("?mode=surf&sort=ping&dir=up")).toEqual(readView(""));
    expect(readView("?mode=unknown").mode).toBe("unknown");
    expect(readView("?sort=toString").sort.key).toBe("players");
  });

  it("fills the capacity bar from 0 to 100", () => {
    expect(fill(server({ players: 4, slots: 16 }))).toBe(25);
    expect(fill(server({ players: 20, slots: 16 }))).toBe(100);
    expect(fill(server({ players: 1, slots: 0 }))).toBe(0);
  });

  it("totals servers and people for the status bar", () => {
    expect(totals([busy, bots, zombie])).toEqual({ servers: 3, people: 13 });
    expect(count(1, "server")).toBe("1 server");
    expect(count(0, "player")).toBe("0 players");
    expect(count(2, "person", "people")).toBe("2 people");
  });

  it("says how long ago the list was made", () => {
    expect(ago(1000, 5000)).toBe("just now");
    expect(ago(0, 40_000)).toBe("40 s ago");
    expect(ago(0, 3 * 60_000 + 5000)).toBe("3 min ago");
    expect(ago(0, 2 * 3_600_000)).toBe("2 h ago");
    expect(ago(5000, 1000)).toBe("just now");
  });
});

it("asks the registry for its list at the path the Worker serves", () => {
  expect(LIST_PATH).toBe(REGISTRY_PATH);
});
