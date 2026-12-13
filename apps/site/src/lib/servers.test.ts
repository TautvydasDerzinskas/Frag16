import { REGISTRY_PATH, type ListedServer } from "@frag16/protocol";
import { describe, expect, it } from "vitest";
import { ago, count, fill, isFull, people, playersText, totals, visible } from "./servers";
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

const none = { query: "", hideEmpty: false, hideFull: false };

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
