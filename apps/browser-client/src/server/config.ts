// The service's settings, from its environment. The Docker image sets the folders; a host sets the rest when its
// defaults don't fit (README.md):
//   FRAG16_PORT                 the HTTP port (8080)
//   FRAG16_ORIGINS              the pages that may play through it, comma separated (https://frag16.com)
//   FRAG16_SITE                 where its own address sends a visitor: the site, whose /servers/ is the list
//   FRAG16_LIST_URL             frag16.com's server list, the only servers it links to
//   FRAG16_DATA                 its volume: game/ (Valve's game data), servers/ (each server's own files)
//   FRAG16_GAME                 Valve's game data, if not in FRAG16_DATA/game
//   FRAG16_MAP_PACK             Frag16's map pack (its folder, holding cstrike/)
//   FRAG16_STEAMCMD             SteamCMD, which downloads the game data on the first start
//   FRAG16_MAX_LINKS            players linked at once, over every server (256)
//   FRAG16_MAX_LINKS_PER_IP     players linked at once from one address: a household, a school (8)
//   FRAG16_CLIENT_IP_HEADER     the header a reverse proxy puts the player's address in (cf-connecting-ip, x-real-ip)
//   FRAG16_ALLOW_PRIVATE        1 links to servers on private addresses: for development only
import { join, resolve } from "node:path";
import { z } from "zod";

export type Config = {
  port: number;
  host: string;
  /** Origins of the pages allowed to open links and read the content, as `scheme://host[:port]`. */
  origins: readonly string[];
  /** The site's address, without a trailing slash. */
  site: string;
  listUrl: string;
  /** Valve's game data: the folder holding valve/ and cstrike/. */
  game: string;
  /** Each server's own files, one folder per address, and when each was last asked for. */
  servers: string;
  /** The map pack's game files (its cstrike/ folder), where the service has the pack. */
  mapPack: string | undefined;
  steamcmd: string | undefined;
  /** The engine's and the client's builds and base-files.txt, as scripts/build.ts put them. */
  build: string;
  maxLinks: number;
  maxLinksPerAddress: number;
  /** A lower-case header name, or undefined to take the address the connection comes from. */
  clientIpHeader: string | undefined;
  allowPrivate: boolean;
};

const origin = z
  .string()
  .trim()
  .transform((text, ctx) => {
    try {
      const url = new URL(text);
      if ((url.protocol === "https:" || url.protocol === "http:") && url.origin === text.replace(/\/$/, ""))
        return url.origin;
    } catch {
      // Reported below.
    }
    ctx.addIssue({ code: "custom", message: `${text} isn't an origin (https://host or https://host:port)` });
    return z.NEVER;
  });

const Env = z.object({
  FRAG16_PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  FRAG16_HOST: z.string().default("0.0.0.0"),
  FRAG16_ORIGINS: z
    .string()
    .default("https://frag16.com")
    .transform((text) => text.split(",").filter((part) => part.trim()))
    .pipe(z.array(origin).min(1)),
  FRAG16_SITE: z.url().default("https://frag16.com"),
  FRAG16_LIST_URL: z.url().default("https://frag16.com/api/servers"),
  FRAG16_DATA: z.string().default("/data"),
  FRAG16_GAME: z.string().optional(),
  FRAG16_MAP_PACK: z.string().optional(),
  FRAG16_STEAMCMD: z.string().optional(),
  FRAG16_MAX_LINKS: z.coerce.number().int().min(1).max(10_000).default(256),
  FRAG16_MAX_LINKS_PER_IP: z.coerce.number().int().min(1).max(1000).default(8),
  FRAG16_CLIENT_IP_HEADER: z
    .string()
    .regex(/^[A-Za-z0-9-]+$/)
    .transform((name) => name.toLowerCase())
    .optional(),
  FRAG16_ALLOW_PRIVATE: z.enum(["0", "1"]).default("0"),
});

/** The settings from `env`, with the build's files in `build`. Throws with every setting that's wrong. */
export function readConfig(env: NodeJS.ProcessEnv, build: string): Config {
  const parsed = Env.safeParse(Object.fromEntries(Object.entries(env).filter(([, value]) => value !== "")));
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
    throw Error(`The settings aren't right.\n${problems.join("\n")}`);
  }
  const e = parsed.data;
  const data = resolve(e.FRAG16_DATA);
  return {
    port: e.FRAG16_PORT,
    host: e.FRAG16_HOST,
    origins: e.FRAG16_ORIGINS,
    site: e.FRAG16_SITE.replace(/\/+$/, ""),
    listUrl: e.FRAG16_LIST_URL,
    game: resolve(e.FRAG16_GAME ?? join(data, "game")),
    servers: join(data, "servers"),
    mapPack: e.FRAG16_MAP_PACK ? join(resolve(e.FRAG16_MAP_PACK), "cstrike") : undefined,
    steamcmd: e.FRAG16_STEAMCMD,
    build: resolve(build),
    maxLinks: e.FRAG16_MAX_LINKS,
    maxLinksPerAddress: e.FRAG16_MAX_LINKS_PER_IP,
    clientIpHeader: e.FRAG16_CLIENT_IP_HEADER,
    allowPrivate: e.FRAG16_ALLOW_PRIVATE === "1",
  };
}
