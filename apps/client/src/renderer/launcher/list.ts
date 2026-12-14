// The Servers screen's list: frag16.com's servers with what each says now over UDP (its name, map, players and ping),
// and the pinned ones on top, those frag16.com doesn't list now included. Pinned first, then by ping: servers that
// answered before those that didn't or haven't yet, then most people, then by name.
import type { ListedMode, ListedServer } from "@frag16/protocol";
import { MODES } from "../../../../site/src/lib/servers";
import type { Probe } from "../../shared/api";

export type ServerRow = {
  address: string;
  name: string;
  map: string;
  mode: ListedMode;
  players: number;
  bots: number;
  slots: number;
  country: string | null;
  /** The round trip of its answer, in milliseconds; null when it didn't answer, undefined before it was asked. */
  ping: number | null | undefined;
  pinned: boolean;
  /** frag16.com lists it now. */
  listed: boolean;
};

export type ModeFilter = ListedMode | "all";
export type RowFilter = { query: string; mode: ModeFilter };

const people = (row: ServerRow) => Math.max(0, row.players - row.bots);
/** Servers that answered come first, by ping; then those not asked yet, then those that didn't answer. */
const pingOrder = (row: ServerRow) => (typeof row.ping === "number" ? row.ping : row.ping === undefined ? 1e6 : 2e6);

export function serverRows(
  listed: readonly ListedServer[],
  probes: ReadonlyMap<string, Probe | null>,
  pins: readonly string[],
): ServerRow[] {
  const rows = new Map<string, ServerRow>();
  for (const server of listed) {
    const probe = probes.get(server.address);
    rows.set(server.address, {
      address: server.address,
      name: probe?.name || server.name,
      map: probe?.map || server.map,
      mode: server.mode,
      players: probe?.players ?? server.players,
      bots: probe?.bots ?? server.bots,
      slots: probe?.slots || server.slots,
      country: server.country,
      ping: probe === undefined ? undefined : (probe?.ping ?? null),
      pinned: pins.includes(server.address),
      listed: true,
    });
  }
  for (const address of pins) {
    if (rows.has(address)) continue;
    const probe = probes.get(address);
    rows.set(address, {
      address,
      name: probe?.name || address,
      map: probe?.map ?? "",
      mode: "unknown",
      players: probe?.players ?? 0,
      bots: probe?.bots ?? 0,
      slots: probe?.slots ?? 0,
      country: null,
      ping: probe === undefined ? undefined : (probe?.ping ?? null),
      pinned: true,
      listed: false,
    });
  }
  return [...rows.values()].sort(
    (a, b) =>
      Number(b.pinned) - Number(a.pinned) ||
      pingOrder(a) - pingOrder(b) ||
      people(b) - people(a) ||
      a.name.localeCompare(b.name) ||
      a.address.localeCompare(b.address),
  );
}

/** The rows the search and the mode chip let through, in their order. Pinned rows filter as the rest do. */
export function filterRows(rows: readonly ServerRow[], { query, mode }: RowFilter): ServerRow[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    if (mode !== "all" && row.mode !== mode) return false;
    const text = `${row.name} ${row.map} ${MODES[row.mode]} ${row.address}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** The row `step` places from `address` in `rows`, for the arrow keys; the first row when `address` isn't there. */
export function stepRow(rows: readonly ServerRow[], address: string | undefined, step: number): string | undefined {
  const at = rows.findIndex((row) => row.address === address);
  if (at < 0) return rows[0]?.address;
  return rows[Math.min(rows.length - 1, Math.max(0, at + step))]?.address;
}
