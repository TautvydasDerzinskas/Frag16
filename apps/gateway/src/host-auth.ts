import { createHash } from "node:crypto";

import { and, eq, isNull, schema } from "@outpost/db";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Ctx } from "./context";

export type HostIdentity = { hostId: string; accountId: string };

declare module "fastify" {
  interface FastifyRequest {
    hostAuth?: HostIdentity;
  }
}

const TOKEN_RE = /^oph_[A-Za-z0-9_-]{20,100}$/;
const TTL_MS = 60_000;
const MAX_ENTRIES = 50_000;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * Bearer-token check for every /host/v1 call. Tokens are looked up by hash and cached for a
 * minute (misses too), so a busy host costs one Postgres query per minute, not per request.
 * Revocation therefore takes effect within TTL_MS.
 */
export function hostAuth(ctx: Ctx) {
  const cache = new Map<string, { id: HostIdentity | null; exp: number }>();

  async function lookup(token: string): Promise<HostIdentity | null> {
    const hash = hashToken(token);
    const now = Date.now();
    const hit = cache.get(hash);
    if (hit && hit.exp > now) return hit.id;
    const [row] = await ctx.db
      .select({ hostId: schema.hosts.id, accountId: schema.hosts.accountId })
      .from(schema.hosts)
      .where(and(eq(schema.hosts.tokenHash, hash), isNull(schema.hosts.revokedAt)))
      .limit(1);
    if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
    cache.set(hash, { id: row ?? null, exp: now + TTL_MS });
    return row ?? null;
  }

  return async function requireHost(req: FastifyRequest, reply: FastifyReply) {
    const header = req.headers.authorization ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    const host = TOKEN_RE.test(token) ? await lookup(token) : null;
    if (!host) return reply.code(401).send({ error: "unauthorized" });
    req.hostAuth = host;
  };
}
