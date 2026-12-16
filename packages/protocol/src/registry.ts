import { z } from "zod";

// The server registry at frag16.com: a public Frag16 Server registers when it comes online and unregisters when it
// stops. The registry checks that the server answers from the internet before it lists it, and checks again every
// few minutes. Workers can't send UDP, so the check is an HTTP request to the server's status reply over TCP.

/** Where the registry takes registrations and serves the list. */
export const REGISTRY_PATH = "/api/servers";
/** The requesting player's approximate country, separate from the shared, cached server list. */
export const COUNTRY_PATH = "/api/country";
export const CountryReply = z.object({
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullable(),
});
export type CountryReply = z.infer<typeof CountryReply>;
/** The server's status reply, on the TCP services port. */
export const STATUS_PATH = "/frag16/status";
/** How often the registry checks each listed server, in seconds. */
export const CHECK_INTERVAL = 180;
/** How often a listed server registers again, in seconds, so it comes back after the registry dropped it. */
export const REREGISTER_INTERVAL = 30 * 60;

/** A one-time value the registry sends with each check; the reply must carry it back. */
export const Nonce = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);

/**
 * The game modes a Frag16 Server runs, by the ids its status reply names them with: classic, Zombie Plague, and
 * Warcraft 3 Frozen Throne. Servers since 0.1.0 send these, so an id is never renamed or reused; a new mode is added at
 * the end.
 */
export const GAME_MODES = ["classic", "zombie", "war3", "csdm", "gungame"] as const;
export const GameMode = z.enum(GAME_MODES);
export type GameMode = z.infer<typeof GameMode>;

/** A listed server's mode when it sent none, or one this registry doesn't know yet (a newer release's). */
export const UNKNOWN_MODE = "unknown";
/** A mode on the list: one of GAME_MODES, or UNKNOWN_MODE. */
export const ListedMode = z.enum([...GAME_MODES, UNKNOWN_MODE]);
export type ListedMode = z.infer<typeof ListedMode>;
/** A mode as a server reports it: one that's missing or unknown reads as UNKNOWN_MODE, and the server is still listed. */
export const ReportedMode = ListedMode.catch(UNKNOWN_MODE);

const Port = z.int().min(1024).max(65535);
const services = {
  servicePort: Port.optional(),
  /** SHA-256 of the current and upcoming WebTransport certificates. */
  fingerprints: z
    .array(z.string().regex(/^[a-f0-9]{64}$/))
    .min(1)
    .max(2)
    .optional(),
};

/** POST /api/servers. The address is the one the request came from; only the port is the server's to say. */
export const RegisterRequest = z
  .object({
    port: Port,
    ...services,
  })
  .refine(({ port, servicePort, fingerprints }) => port !== servicePort && (!fingerprints || !!servicePort));
export type RegisterRequest = z.infer<typeof RegisterRequest>;

/** 201 from POST /api/servers. `token` unregisters it (DELETE /api/servers/{id}, Authorization: Bearer). */
export const RegisterResponse = z.object({
  id: z.string(),
  token: z.string(),
  /** Seconds until the server should register again. */
  interval: z.int().min(60),
  /**
   * The IPv4 address the server is listed at, the one the request came from: where players reach it, which it names
   * as the place their games download a map's files from (sv_downloadurl).
   */
  address: z.string(),
});
export type RegisterResponse = z.infer<typeof RegisterResponse>;

/** Why a registration was refused, with a message for the host's console. */
export const RegisterError = z.object({
  error: z.enum(["invalid", "ipv6", "limit", "unreachable", "reply"]),
  message: z.string(),
});
export type RegisterError = z.infer<typeof RegisterError>;

/** GET {STATUS_PATH}?nonce=…: what the server says about itself, all of it public. */
export const StatusReply = z.object({
  ...services,
  nonce: Nonce,
  name: z.string().trim().min(1).max(64),
  map: z.string().regex(/^[A-Za-z0-9_\-.]{1,32}$/),
  /** People and bots. */
  players: z.int().min(0).max(64),
  bots: z.int().min(0).max(64),
  slots: z.int().min(1).max(64),
  mode: ReportedMode,
  version: z.string().max(32),
});
export type StatusReply = z.infer<typeof StatusReply>;

/** One server in GET /api/servers. Times are in milliseconds. */
export const ListedServer = z.object({
  ...services,
  id: z.string(),
  /** ip:port, for a Xash3D client's `connect`. */
  address: z.string(),
  /** Two-letter country of the address, when Cloudflare knows it. */
  country: z.string().length(2).nullable(),
  name: z.string(),
  map: z.string(),
  players: z.int(),
  bots: z.int(),
  slots: z.int(),
  mode: ListedMode,
  version: z.string(),
  /** When it registered. */
  since: z.number(),
  /** When the registry last heard from it. */
  checkedAt: z.number(),
});
export type ListedServer = z.infer<typeof ListedServer>;

export const ServerList = z.object({
  servers: z.array(ListedServer),
  generatedAt: z.number(),
});
export type ServerList = z.infer<typeof ServerList>;
