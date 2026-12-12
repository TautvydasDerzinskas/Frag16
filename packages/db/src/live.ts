import type { HostState, ServersSnapshot } from "@outpost/protocol";
import { RK, type Redis } from "./redis";

/** Registration facts the snapshot needs, cached next to the live state. */
export type ServerMeta = {
  id: string;
  hostId: string;
  name: string;
  gamePort: number;
  bridgePort: number | null;
  slots: number;
  region: string | null;
  tags: string[];
  password: boolean;
  /** Public IP the host link comes from; used for the desktop address when the port is public. */
  ip: string | null;
};

/** Latest state message plus when it arrived and whether the host link is up. */
export type LiveState = Omit<HostState, "type"> & { at: number; linked: boolean };

export async function writeMeta(redis: Redis, meta: ServerMeta): Promise<void> {
  await redis.hset(RK.srv(meta.id), "meta", JSON.stringify(meta));
}

export async function writeState(redis: Redis, id: string, state: LiveState): Promise<void> {
  await redis.multi().hset(RK.srv(id), "st", JSON.stringify(state)).zadd(RK.srvSeen, state.at, id).exec();
}

export async function markUnlinked(redis: Redis, id: string): Promise<void> {
  const raw = await redis.hget(RK.srv(id), "st");
  if (!raw) return;
  const st = JSON.parse(raw) as LiveState;
  await redis.hset(RK.srv(id), "st", JSON.stringify({ ...st, linked: false }));
}

export const EMPTY_SNAPSHOT: ServersSnapshot = { generatedAt: 0, servers: [], totals: { servers: 0, players: 0 } };

export async function readSnapshotRaw(redis: Redis): Promise<string> {
  return (await redis.get(RK.snapshot)) ?? JSON.stringify(EMPTY_SNAPSHOT);
}

export async function readSnapshot(redis: Redis): Promise<ServersSnapshot> {
  return JSON.parse(await readSnapshotRaw(redis)) as ServersSnapshot;
}
