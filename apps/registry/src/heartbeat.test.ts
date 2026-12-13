import { describe, expect, it } from "vitest";
import { CHECK_INTERVAL, type StatusReply } from "@frag16/protocol";
import type { Deps } from "./api";
import { sweep } from "./heartbeat";
import { findByAddress, FORGET_AFTER, listVisible, upsert } from "./store";
import { memoryDb } from "./testing/db";
import { fakeDial, httpJson, nonceOf } from "./testing/socket";

const T = 1_800_000_000_000;
const status = (nonce: string, map = "de_dust2"): StatusReply => ({
  nonce,
  name: "Frag16 Classic",
  map,
  players: 4,
  bots: 0,
  slots: 16,
  mode: "classic",
  version: "0.1.0",
});

async function seeded(ports: number[]) {
  const db = memoryDb();
  for (const port of ports) {
    await upsert(db, {
      id: `s${port}`.padEnd(10, "a"),
      ip: "203.0.113.7",
      port,
      tokenHash: "h",
      country: null,
      status: status("abcdefghijklmnopqrstuvwx"),
      now: T,
    });
  }
  return db;
}

const depsAt = (db: Deps["db"], now: number, dial: Deps["dial"]): Deps => ({
  db,
  dial,
  now: () => now,
  random: (size) => new Uint8Array(size).fill(65),
});

describe("heartbeat", () => {
  it("refreshes servers that answer and counts failures for those that don't", async () => {
    const db = await seeded([27015, 27016]);
    const dial = fakeDial((request) =>
      request.includes(":27015") ? httpJson(status(nonceOf(request), "de_nuke")) : undefined,
    );
    const later = T + CHECK_INTERVAL * 1000;
    expect(await sweep(depsAt(db, later, dial))).toEqual({ checked: 2, ok: 1, forgotten: 0 });
    expect(await findByAddress(db, "203.0.113.7", 27015)).toMatchObject({ map: "de_nuke", ok_at: later, failures: 0 });
    expect(await findByAddress(db, "203.0.113.7", 27016)).toMatchObject({ failures: 1, ok_at: T, checked_at: later });
  });

  it("checks nothing that isn't due, and at most the limit per run", async () => {
    const db = await seeded([27015, 27016, 27017]);
    const dial = fakeDial((request) => httpJson(status(nonceOf(request))));
    expect(await sweep(depsAt(db, T + 1000, dial))).toEqual({ checked: 0, ok: 0, forgotten: 0 });
    expect(await sweep(depsAt(db, T + CHECK_INTERVAL * 1000, dial), 2)).toMatchObject({ checked: 2 });
    expect(dial.calls).toHaveLength(2);
  });

  it("hides a server that went away, then forgets it after an hour", async () => {
    const db = await seeded([27015]);
    const gone = fakeDial("refuse");
    await sweep(depsAt(db, T + CHECK_INTERVAL * 1000, gone));
    await sweep(depsAt(db, T + 2 * CHECK_INTERVAL * 1000, gone));
    expect(await listVisible(db, T + 2 * CHECK_INTERVAL * 1000)).toEqual([]);
    expect(await sweep(depsAt(db, T + FORGET_AFTER + 1, gone))).toMatchObject({ forgotten: 1 });
  });
});
