import "server-only";
import { desc, eq, readSnapshot, readSnapshotRaw, schema } from "@outpost/db";
import type { ServersSnapshot } from "@outpost/protocol";
import { infra } from "./infra";

export const getSnapshot = (): Promise<ServersSnapshot> => readSnapshot(infra().redis);
export const getSnapshotRaw = (): Promise<string> => readSnapshotRaw(infra().redis);

export type Favorite = { id: string; name: string };

export async function getFavorites(accountId: string): Promise<Favorite[]> {
  return infra()
    .db.select({ id: schema.gameServers.id, name: schema.gameServers.name })
    .from(schema.serverFavorites)
    .innerJoin(schema.gameServers, eq(schema.gameServers.id, schema.serverFavorites.serverId))
    .where(eq(schema.serverFavorites.accountId, accountId))
    .orderBy(desc(schema.serverFavorites.createdAt));
}
