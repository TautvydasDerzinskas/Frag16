// The registry's HTTP API, as a function of the request and what it needs, so tests run it without a Worker:
//   GET    /api/servers       the public list
//   POST   /api/servers       a server registers ({ port }); it is checked at the address the request came from
//   DELETE /api/servers/{id}  a server unregisters, with the token it got (Authorization: Bearer …)
import {
  COUNTRY_PATH,
  type CountryReply,
  REGISTRY_PATH,
  REREGISTER_INTERVAL,
  RegisterRequest,
  type RegisterError,
  type RegisterResponse,
  type ServerList,
} from "@frag16/protocol";
import { hashToken, newId, newNonce, newToken, type Random } from "./ids";
import { type Dial, probe } from "./probe";
import { countByIp, type Db, findByAddress, listVisible, MAX_PER_IP, remove, upsert } from "./store";

export type Deps = {
  db: Db;
  dial: Dial;
  random: Random;
  now: () => number;
  /** Takes registrations from private and loopback addresses: local development only. */
  allowPrivate?: boolean;
};

/** How long browsers and Cloudflare's cache may keep the list, in seconds. */
export const LIST_MAX_AGE = 30;
const MAX_BODY = 1024;

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });

const refuse = (status: number, error: RegisterError["error"], message: string): Response =>
  json(status, { error, message } satisfies RegisterError);

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/** Loopback, private, link-local, carrier-grade NAT and other addresses nobody on the internet can reach. */
export function isPrivate(ip: string): boolean {
  const parts = IPV4.exec(ip)?.slice(1).map(Number);
  if (!parts || parts.some((part) => part > 255)) return true;
  const [a = 0, b = 0] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}

/** The request's country from Cloudflare, without its codes for unknown (XX) and Tor (T1). */
export function countryOf(request: Request): string | null {
  const country = (request as Request & { cf?: { country?: unknown } }).cf?.country;
  return typeof country === "string" && /^[A-Z]{2}$/.test(country) && country !== "XX" && country !== "T1"
    ? country
    : null;
}

async function readBody(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.length > MAX_BODY) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function register(request: Request, deps: Deps): Promise<Response> {
  const ip = request.headers.get("cf-connecting-ip") ?? "";
  if (ip.includes(":")) {
    return refuse(400, "ipv6", "Register over IPv4: the list shows IPv4 addresses, which every client can join.");
  }
  if (!IPV4.test(ip) || (!deps.allowPrivate && isPrivate(ip))) {
    return refuse(400, "invalid", "This address can't be reached from the internet.");
  }
  const body = RegisterRequest.safeParse(await readBody(request));
  if (!body.success) return refuse(400, "invalid", "Send { port } with the game port, 1024 to 65535.");
  const { port, servicePort, fingerprints } = body.data;
  const checkPort = servicePort ?? port;
  const existing = await findByAddress(deps.db, ip, port);
  if (!existing && (await countByIp(deps.db, ip)) >= MAX_PER_IP) {
    return refuse(429, "limit", `One address can list ${MAX_PER_IP} servers.`);
  }
  const result = await probe(deps.dial, ip, port, newNonce(deps.random), undefined, servicePort);
  if (!result.ok) {
    return result.reason === "unreachable"
      ? refuse(
          422,
          "unreachable",
          `Not reachable from the internet at ${ip}:${checkPort}. Forward port ${checkPort}, TCP and UDP, to this server.`,
        )
      : refuse(422, "reply", `Port ${checkPort} at ${ip} answered, but not as a Frag16 Server.`);
  }
  if (
    result.status.servicePort !== servicePort ||
    JSON.stringify(result.status.fingerprints) !== JSON.stringify(fingerprints)
  )
    return refuse(422, "reply", "The services port or certificate fingerprints differ from the registration.");
  const token = newToken(deps.random);
  const id = await upsert(deps.db, {
    id: existing?.id ?? newId(deps.random),
    ip,
    port,
    tokenHash: await hashToken(token),
    country: countryOf(request),
    status: result.status,
    now: deps.now(),
  });
  return json(201, { id, token, interval: REREGISTER_INTERVAL, address: ip } satisfies RegisterResponse);
}

async function unregister(request: Request, id: string, deps: Deps): Promise<Response> {
  const token = /^Bearer ([A-Za-z0-9_-]{16,128})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (token && (await remove(deps.db, id, await hashToken(token)))) return new Response(null, { status: 204 });
  return json(404, { error: "Not found." });
}

async function list(deps: Deps): Promise<Response> {
  const now = deps.now();
  const body: ServerList = { servers: await listVisible(deps.db, now), generatedAt: now };
  return json(200, body, { "cache-control": `public, max-age=${LIST_MAX_AGE}` });
}

export async function handle(request: Request, deps: Deps): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname === COUNTRY_PATH) {
    if (request.method !== "GET") return json(405, { error: "Use GET." }, { allow: "GET" });
    // A self-hosted play page can request this too. Never share a cached visitor's country.
    return json(200, { country: countryOf(request) } satisfies CountryReply, {
      "cache-control": "private, no-store",
      "access-control-allow-origin": "*",
    });
  }
  if (pathname === REGISTRY_PATH) {
    if (request.method === "GET") return list(deps);
    if (request.method === "POST") return register(request, deps);
    return json(405, { error: "Use GET or POST." }, { allow: "GET, POST" });
  }
  const id = pathname.startsWith(REGISTRY_PATH + "/") ? pathname.slice(REGISTRY_PATH.length + 1) : "";
  if (/^[a-z2-9]{10}$/.test(id)) {
    if (request.method === "DELETE") return unregister(request, id, deps);
    return json(405, { error: "Use DELETE." }, { allow: "DELETE" });
  }
  return json(404, { error: "Not found." });
}
