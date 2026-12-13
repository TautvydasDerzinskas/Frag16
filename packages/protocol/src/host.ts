import { z } from "zod";
import { idPattern } from "./ids";

/** Stock and custom map names: what the engine accepts as a file name. */
export const MapName = z.string().regex(/^[A-Za-z0-9_\-.]{1,32}$/);
export const ProfileId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
export const ServerId = z.string().regex(idPattern("srv"));
export const ConnId = z.string().regex(/^c_[A-Za-z0-9]{2,32}$/);

/** PUT /host/v1/servers/{profileId}: static facts about one server. Returns { serverId }. */
export const ServerRegistration = z.object({
  name: z.string().trim().min(1).max(64),
  gamePort: z.int().min(1).max(65535),
  /** UDP port of the WebRTC bridge; absent when the host has no bridge (desktop clients only). */
  bridgePort: z.int().min(1).max(65535).optional(),
  slots: z.int().min(1).max(64),
  /** Free-text hint shown in the list, for example "Frankfurt". The web may override it from geo-IP. */
  region: z.string().trim().max(32).optional(),
  tags: z
    .array(z.string().regex(/^[A-Za-z0-9 _+-]{1,12}$/))
    .max(6)
    .default([]),
  password: z.boolean().default(false),
  outpostVersion: z.string().max(32).optional(),
});
export type ServerRegistration = z.infer<typeof ServerRegistration>;

export const RosterEntry = z.object({
  uid: z.int().min(1).max(65535),
  name: z.string().max(64),
  score: z.int().min(-9999).max(9999),
  time: z.int().min(0),
  connId: ConnId.nullable(),
});

const Hello = z.object({
  type: z.literal("hello"),
  serverId: ServerId,
  outpost: z.string().max(32),
  bridgeProtocol: z.int().min(0).optional(),
  bridgePort: z.int().min(1).max(65535).optional(),
});
const State = z.object({
  type: z.literal("state"),
  status: z.enum(["online", "starting", "stopping"]),
  map: MapName,
  /** The map after this one (AMXX amx_nextmap, else the next mapcycle entry). Web players download it before the change. */
  nextMap: MapName.optional(),
  /** Human players only; bots are counted separately. */
  players: z.int().min(0).max(64),
  slots: z.int().min(1).max(64),
  bots: z.int().min(0).max(64).default(0),
  roster: z.array(RosterEntry).max(64).default([]),
  amxx: z.object({ enabled: z.boolean(), plugins: z.array(z.string().max(64)).max(128) }).optional(),
});
const Pong = z.object({ type: z.literal("pong"), nonce: z.string().max(64) });

/** Messages a host sends on the host link (GET /host/v1/connect). Signaling types arrive with the play flow. */
export const HostMessage = z.discriminatedUnion("type", [Hello, State, Pong]);
export type HostMessage = z.infer<typeof HostMessage>;
export type HostState = z.infer<typeof State>;

export type WebToHost =
  | { type: "welcome"; serverId: string; heartbeatMs: number; offlineAfterMs: number }
  | { type: "ping"; nonce: string }
  | { type: "delist"; reason: string }
  | { type: "error"; code: string; message: string };
