/** Product limits shared by the web app, the gateway, the worker and (via JSON Schema) Frag16 Server. */
export const LIMITS = {
  clanMaxMembers: 50,
  nickMin: 3,
  nickMax: 24,
  /** Hosts send a `state` message this often. */
  heartbeatMs: 10_000,
  /** No state for this long: hidden from the server list. */
  offlineAfterMs: 30_000,
  /** No state for this long: removed from the live registry. */
  removeAfterMs: 120_000,
  /** Max round reports in one POST /host/v1/rounds. */
  roundsPerRequest: 50,
  /** Reports whose round ended longer ago than this are rejected (spool replays must be newer). */
  roundMaxAgeMs: 7 * 24 * 3600_000,
} as const;
