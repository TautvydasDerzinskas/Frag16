"use server";

import { and, count, eq, schema } from "@outpost/db";
import { infra } from "@/lib/infra";
import { getSession } from "@/lib/session";

const MAX_PINS = 50;

export type PinResult = { ok: true; pinned: boolean } | { ok: false; error: "login" | "limit" | "unknown" };

/** Pin or unpin a server for the signed-in account. Pinned servers sit above the list. */
export async function setPinned(serverId: string, pinned: boolean): Promise<PinResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "login" };
  const { db } = infra();
  const accountId = session.account.id;
  const t = schema.serverFavorites;

  if (!pinned) {
    await db.delete(t).where(and(eq(t.accountId, accountId), eq(t.serverId, serverId)));
    return { ok: true, pinned: false };
  }
  const [exists] = await db
    .select({ id: schema.gameServers.id })
    .from(schema.gameServers)
    .where(eq(schema.gameServers.id, serverId))
    .limit(1);
  if (!exists) return { ok: false, error: "unknown" };
  const [{ n }] = (await db.select({ n: count() }).from(t).where(eq(t.accountId, accountId))) as [{ n: number }];
  if (n >= MAX_PINS) return { ok: false, error: "limit" };
  await db.insert(t).values({ accountId, serverId }).onConflictDoNothing();
  return { ok: true, pinned: true };
}
