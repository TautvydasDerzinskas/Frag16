import { describe, expect, it } from "vitest";
import type { StatusReply } from "@frag16/protocol";
import {
  countByIp,
  due,
  findByAddress,
  FORGET_AFTER,
  listVisible,
  prune,
  recordFailure,
  recordOk,
  remove,
  STALE_AFTER,
  upsert,
} from "./store";
import { memoryDb } from "./testing/db";

const status: StatusReply = {
  nonce: "abcdefghijklmnopqrstuvwx",
  name: "Frag16 Classic",
  map: "de_dust2",
  players: 10,
  bots: 8,
  slots: 16,
  mode: "classic",
  version: "0.1.0",
};
const T = 1_800_000_000_000;
const registration = {
  id: "aaaaaaaaaa",
  ip: "203.0.113.7",
  port: 27015,
  tokenHash: "h1",
  country: "LT",
  status,
  now: T,
};

describe("servers table", () => {
  it("keeps an address's id when it registers again, with the new token", async () => {
    const db = memoryDb();
    expect(await upsert(db, registration)).toBe("aaaaaaaaaa");
    expect(await upsert(db, { ...registration, id: "bbbbbbbbbb", tokenHash: "h2", now: T + 1000 })).toBe("aaaaaaaaaa");
    const row = await findByAddress(db, "203.0.113.7", 27015);
    expect(row).toMatchObject({ id: "aaaaaaaaaa", token_hash: "h2", registered_at: T, ok_at: T + 1000 });
    expect(await countByIp(db, "203.0.113.7")).toBe(1);
  });

  it("removes a server only with its own token", async () => {
    const db = memoryDb();
    await upsert(db, registration);
    expect(await remove(db, "aaaaaaaaaa", "wrong")).toBe(false);
    expect(await remove(db, "aaaaaaaaaa", "h1")).toBe(true);
    expect(await findByAddress(db, "203.0.113.7", 27015)).toBeNull();
  });

  it("lists people first, and hides a server after two failed checks or when checks stopped", async () => {
    const db = memoryDb();
    await upsert(db, registration);
    await upsert(db, {
      ...registration,
      id: "cccccccccc",
      port: 27016,
      status: { ...status, name: "Busy", players: 12, bots: 0 },
    });
    expect((await listVisible(db, T)).map((s) => s.name)).toEqual(["Busy", "Frag16 Classic"]);
    expect((await listVisible(db, T))[1]).toMatchObject({ address: "203.0.113.7:27015", country: "LT", players: 10 });

    await db.batch([recordFailure(db, "cccccccccc", T + 1)]);
    expect(await listVisible(db, T + 1)).toHaveLength(2);
    await db.batch([recordFailure(db, "cccccccccc", T + 2)]);
    expect((await listVisible(db, T + 2)).map((s) => s.name)).toEqual(["Frag16 Classic"]);
    await db.batch([recordOk(db, "cccccccccc", { ...status, name: "Busy again" }, T + 3)]);
    expect(await listVisible(db, T + 3)).toHaveLength(2);

    expect(await listVisible(db, T + 3 + STALE_AFTER + 1)).toEqual([]);
  });

  it("lists the mode each check reported, and one this code doesn't know as unknown", async () => {
    const db = memoryDb();
    await upsert(db, registration);
    await db.batch([recordOk(db, "aaaaaaaaaa", { ...status, mode: "zombie" }, T + 1)]);
    expect((await listVisible(db, T + 1))[0]?.mode).toBe("zombie");
    // A newer release stored a mode, and was rolled back.
    await db.prepare("UPDATE servers SET mode = 'gungame'").run();
    expect((await listVisible(db, T + 1))[0]?.mode).toBe("unknown");
  });

  it("picks due checks oldest first and forgets servers silent for an hour", async () => {
    const db = memoryDb();
    await upsert(db, registration);
    await upsert(db, { ...registration, id: "cccccccccc", port: 27016, now: T + 60_000 });
    expect(await due(db, T + 60_000, 10)).toEqual([]);
    expect((await due(db, T + 300_000, 10)).map((r) => r.id)).toEqual(["aaaaaaaaaa", "cccccccccc"]);
    expect((await due(db, T + 300_000, 1)).map((r) => r.id)).toEqual(["aaaaaaaaaa"]);
    expect(await prune(db, T + FORGET_AFTER + 1)).toBe(1);
    expect(await countByIp(db, "203.0.113.7")).toBe(1);
  });
});
