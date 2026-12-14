import type { ListedServer } from "@frag16/protocol";
import { describe, expect, it } from "vitest";
import type { Probe } from "../../shared/api";
import { filterRows, serverRows, stepRow } from "./list";

const listed = (address: string, name: string, extra: Partial<ListedServer> = {}): ListedServer => ({
  id: address.replaceAll(/\W/g, "").slice(0, 10).padEnd(10, "x"),
  address,
  country: "LT",
  name,
  map: "de_dust2",
  players: 4,
  bots: 0,
  slots: 20,
  mode: "classic",
  version: "0.1.0",
  since: 1,
  checkedAt: 2,
  ...extra,
});
const probe = (ping: number, extra: Partial<Probe> = {}): Probe => ({
  ping,
  name: "",
  map: "",
  players: 4,
  slots: 20,
  bots: 0,
  ...extra,
});

describe("the Servers screen's list", () => {
  const list = [
    listed("203.0.113.1:27015", "Far away", { players: 10 }),
    listed("203.0.113.2:27015", "Close by"),
    listed("203.0.113.3:27015", "Quiet"),
    listed("203.0.113.4:27015", "Not asked yet", { players: 12, bots: 2 }),
    listed("203.0.113.5:27015", "Zombies", { mode: "zombie", map: "zm_pack" }),
  ];
  const probes = new Map<string, Probe | null>([
    ["203.0.113.1:27015", probe(120)],
    ["203.0.113.2:27015", probe(18, { name: "Close by, renamed", map: "de_inferno", players: 7 })],
    ["203.0.113.3:27015", null],
    ["203.0.113.5:27015", probe(40)],
    ["198.51.100.9:27015", probe(25, { name: "Our own server", map: "cs_office", players: 2, slots: 10 })],
  ]);

  it("puts the pinned on top, then the rest by ping, with what each server says now", () => {
    const rows = serverRows(list, probes, ["203.0.113.1:27015", "198.51.100.9:27015", "192.0.2.1:27015"]);
    expect(rows.map((r) => [r.name, r.pinned, r.ping])).toEqual([
      ["Our own server", true, 25],
      ["Far away", true, 120],
      ["192.0.2.1:27015", true, undefined],
      ["Close by, renamed", false, 18],
      ["Zombies", false, 40],
      ["Not asked yet", false, undefined],
      ["Quiet", false, null],
    ]);
    expect(rows[3]).toMatchObject({ map: "de_inferno", players: 7, mode: "classic", country: "LT", listed: true });
    expect(rows[0]).toMatchObject({ map: "cs_office", slots: 10, mode: "unknown", country: null, listed: false });
  });

  it("filters by words and mode, pinned rows as the rest", () => {
    const rows = serverRows(list, probes, ["203.0.113.5:27015"]);
    expect(filterRows(rows, { query: "", mode: "zombie" }).map((r) => r.name)).toEqual(["Zombies"]);
    expect(filterRows(rows, { query: "inferno close", mode: "all" }).map((r) => r.name)).toEqual(["Close by, renamed"]);
    expect(filterRows(rows, { query: "zombie plague", mode: "all" }).map((r) => r.name)).toEqual(["Zombies"]);
    expect(filterRows(rows, { query: "203.0.113.3", mode: "classic" }).map((r) => r.name)).toEqual(["Quiet"]);
  });

  it("moves the selection with the arrow keys, within the list", () => {
    const rows = serverRows(list, probes, []);
    expect(stepRow(rows, undefined, 1)).toBe(rows[0]?.address);
    expect(stepRow(rows, rows[0]?.address, 1)).toBe(rows[1]?.address);
    expect(stepRow(rows, rows[0]?.address, -1)).toBe(rows[0]?.address);
    expect(stepRow(rows, rows.at(-1)?.address, 1)).toBe(rows.at(-1)?.address);
    expect(stepRow([], "x", 1)).toBeUndefined();
  });
});
