// The heartbeat: each run checks the servers whose check is due, records what they say, and forgets servers that
// stopped answering an hour ago. Cron runs it every minute; a run checks at most `limit` servers, since a free Worker
// makes at most 50 outbound connections per run.
import { newNonce } from "./ids";
import { probe } from "./probe";
import { type Deps } from "./api";
import { due, prune, recordFailure, recordOk, type Statement } from "./store";

export const SWEEP_LIMIT = 40;
/** Checks in flight at once: a Worker keeps at most six connections open. */
export const SWEEP_CONCURRENCY = 5;

export type SweepResult = { checked: number; ok: number; forgotten: number };

export async function sweep(deps: Deps, limit = SWEEP_LIMIT): Promise<SweepResult> {
  const now = deps.now();
  const servers = await due(deps.db, now, limit);
  const updates: Statement[] = [];
  let ok = 0;
  let next = 0;
  const worker = async () => {
    while (next < servers.length) {
      const server = servers[next++];
      if (!server) break;
      const result = await probe(
        deps.dial,
        server.ip,
        server.port,
        newNonce(deps.random),
        undefined,
        server.service_port ?? undefined,
      );
      const verified = result.ok && (result.status.servicePort ?? null) === server.service_port;
      if (verified) ok++;
      updates.push(
        verified && result.ok
          ? recordOk(deps.db, server.id, result.status, deps.now())
          : recordFailure(deps.db, server.id, deps.now()),
      );
    }
  };
  await Promise.all(Array.from({ length: Math.min(SWEEP_CONCURRENCY, servers.length) }, worker));
  if (updates.length) await deps.db.batch(updates);
  const forgotten = await prune(deps.db, deps.now());
  return { checked: servers.length, ok, forgotten };
}
