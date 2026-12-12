import { z } from "zod";
import { ConnId, MapName, ServerId } from "./host";
import { idPattern } from "./ids";

const Team = z.enum(["T", "CT", "SPEC"]);
const Count = z.int().min(0).max(255);

export const RoundPlayer = z
  .object({
    uid: z.int().min(1).max(65535),
    connId: ConnId.nullable().default(null),
    /** Set only for players who joined through the web while logged in. */
    accountId: z.string().regex(idPattern("usr")).nullable().default(null),
    team: Team,
    k: Count,
    d: Count,
    hs: Count,
    dmg: z.int().min(0).max(100_000),
    plant: Count,
    defuse: Count,
    alive: z.boolean(),
  })
  .refine((p) => p.hs <= p.k, { message: "hs > k" });
export type RoundPlayer = z.infer<typeof RoundPlayer>;

export const RoundKill = z.object({
  t: z.number().min(0),
  k: z.int().min(0).max(65535),
  v: z.int().min(1).max(65535),
  w: z.string().max(32),
  hs: z.boolean(),
});

/** One finished round. (serverId, sessionId, seq) is the idempotency key: resending is always safe. */
export const RoundReport = z
  .object({
    serverId: ServerId,
    /** Changes every time the game server process starts. */
    sessionId: z.string().regex(/^ses_[A-Za-z0-9]{4,40}$/),
    seq: z.int().min(0).max(1_000_000_000),
    map: MapName,
    round: z.int().min(0).max(10_000),
    startedAt: z.iso.datetime(),
    endedAt: z.iso.datetime(),
    winner: z.enum(["T", "CT", "DRAW"]),
    reason: z.string().max(32).optional(),
    score: z.object({ CT: Count, T: Count }).optional(),
    players: z.array(RoundPlayer).max(64),
    kills: z.array(RoundKill).max(512).default([]),
  })
  .refine((r) => Date.parse(r.endedAt) >= Date.parse(r.startedAt), { message: "endedAt before startedAt" });
export type RoundReport = z.infer<typeof RoundReport>;

/** POST /host/v1/rounds accepts one report or an array of them. */
export const RoundUpload = z.union([RoundReport.transform((r) => [r]), z.array(RoundReport).min(1).max(50)]);
