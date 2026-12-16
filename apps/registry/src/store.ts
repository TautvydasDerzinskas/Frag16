// The servers table in D1. Only the part of D1's API used here is typed (`Db`), so tests run the same SQL on
// node:sqlite.
import { CHECK_INTERVAL, type ListedServer, ReportedMode, type StatusReply } from "@frag16/protocol";

export interface Statement {
  bind(...values: unknown[]): Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

export interface Db {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<unknown[]>;
}

export type Row = {
  id: string;
  ip: string;
  port: number;
  token_hash: string;
  service_port: number | null;
  fingerprints: string | null;
  country: string | null;
  name: string;
  map: string;
  players: number;
  bots: number;
  slots: number;
  /** A ListedMode, read back through ReportedMode: after a rollback the table can hold one this code doesn't know. */
  mode: string;
  version: string;
  registered_at: number;
  ok_at: number;
  checked_at: number;
  failures: number;
};

/** Hidden after this many checks in a row fail. */
export const HIDE_AFTER_FAILURES = 2;
/** Hidden when no check ran this long, so a stopped heartbeat doesn't leave a stale list. */
export const STALE_AFTER = 15 * 60 * 1000;
/** Forgotten after this long without a good check. */
export const FORGET_AFTER = 60 * 60 * 1000;
/** Servers one address may list. */
export const MAX_PER_IP = 8;

export const findByAddress = (db: Db, ip: string, port: number): Promise<Row | null> =>
  db.prepare("SELECT * FROM servers WHERE ip = ? AND port = ?").bind(ip, port).first<Row>();

export async function countByIp(db: Db, ip: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM servers WHERE ip = ?").bind(ip).first<{ n: number }>();
  return row?.n ?? 0;
}

export type Registration = {
  id: string;
  ip: string;
  port: number;
  tokenHash: string;
  country: string | null;
  status: StatusReply;
  now: number;
};

/** Lists a server that just answered, or refreshes it with a new token; the id of an address never changes. */
export async function upsert(db: Db, r: Registration): Promise<string> {
  const { status: s } = r;
  const row = await db
    .prepare(
      `INSERT INTO servers (id, ip, port, token_hash, country, name, map, players, bots, slots, mode, version,
         registered_at, ok_at, checked_at, service_port, fingerprints, failures)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
       ON CONFLICT (ip, port) DO UPDATE SET token_hash = excluded.token_hash, country = excluded.country,
         name = excluded.name, map = excluded.map, players = excluded.players, bots = excluded.bots,
         slots = excluded.slots, mode = excluded.mode, version = excluded.version, ok_at = excluded.ok_at,
         checked_at = excluded.checked_at, service_port=excluded.service_port, fingerprints=excluded.fingerprints, failures = 0
       RETURNING id`,
    )
    .bind(
      r.id,
      r.ip,
      r.port,
      r.tokenHash,
      r.country,
      s.name,
      s.map,
      s.players,
      s.bots,
      s.slots,
      s.mode,
      s.version,
      r.now,
      r.now,
      r.now,
      s.servicePort ?? null,
      s.fingerprints ? JSON.stringify(s.fingerprints) : null,
    )
    .first<{ id: string }>();
  if (!row) throw Error("The server was not saved.");
  return row.id;
}

/** Removes a server if the token is its own; says whether it did. */
export async function remove(db: Db, id: string, tokenHash: string): Promise<boolean> {
  const row = await db
    .prepare("DELETE FROM servers WHERE id = ? AND token_hash = ? RETURNING id")
    .bind(id, tokenHash)
    .first<{ id: string }>();
  return !!row;
}

/** The public list: servers whose last checks passed, busiest first. */
export async function listVisible(db: Db, now: number): Promise<ListedServer[]> {
  const { results } = await db
    .prepare(
      `SELECT * FROM servers WHERE failures < ? AND checked_at > ?
       ORDER BY players - bots DESC, players DESC, name COLLATE NOCASE`,
    )
    .bind(HIDE_AFTER_FAILURES, now - STALE_AFTER)
    .all<Row>();
  return results.map((row) => ({
    id: row.id,
    address: `${row.ip}:${row.port}`,
    country: row.country,
    ...(row.service_port ? { servicePort: row.service_port } : {}),
    ...(row.fingerprints ? { fingerprints: JSON.parse(row.fingerprints) as string[] } : {}),
    name: row.name,
    map: row.map,
    players: row.players,
    bots: row.bots,
    slots: row.slots,
    mode: ReportedMode.parse(row.mode),
    version: row.version,
    since: row.registered_at,
    checkedAt: row.ok_at,
  }));
}

/** The servers whose check is due, the longest-waiting first. */
export async function due(db: Db, now: number, limit: number): Promise<Row[]> {
  const { results } = await db
    .prepare("SELECT * FROM servers WHERE checked_at <= ? ORDER BY checked_at LIMIT ?")
    .bind(now - CHECK_INTERVAL * 1000, limit)
    .all<Row>();
  return results;
}

export const recordOk = (db: Db, id: string, s: StatusReply, now: number): Statement =>
  db
    .prepare(
      `UPDATE servers SET name = ?, map = ?, players = ?, bots = ?, slots = ?, mode = ?, version = ?, ok_at = ?,
         checked_at = ?, failures = 0 WHERE id = ?`,
    )
    .bind(s.name, s.map, s.players, s.bots, s.slots, s.mode, s.version, now, now, id);

export const recordFailure = (db: Db, id: string, now: number): Statement =>
  db.prepare("UPDATE servers SET checked_at = ?, failures = failures + 1 WHERE id = ?").bind(now, id);

/** Forgets servers that haven't answered for an hour; returns how many. */
export async function prune(db: Db, now: number): Promise<number> {
  const { results } = await db
    .prepare("DELETE FROM servers WHERE ok_at < ? RETURNING id")
    .bind(now - FORGET_AFTER)
    .all<{ id: string }>();
  return results.length;
}
