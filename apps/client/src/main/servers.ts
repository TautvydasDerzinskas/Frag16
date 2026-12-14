// frag16.com's server list, as the client shows it: GET /api/servers, which every fetch counts as one Worker request
// on Cloudflare's free plan (100,000 a day). So the client asks at most once every 30 seconds, as long as Cloudflare
// keeps the list anyway, and a Refresh sooner than 10 seconds after the last fetch answers from the one it has.
import { type ListedServer, ServerList } from "@frag16/protocol";

export const LIST_URL = "https://frag16.com/api/servers";
/** How long a fetched list answers before the next fetch, in milliseconds: frag16.com caches it as long. */
export const LIST_FRESH_MS = 30_000;
/** How soon after a fetch a Refresh may fetch again, in milliseconds. */
export const REFRESH_MIN_MS = 10_000;
const TIMEOUT_MS = 8000;

export type ListResult = {
  servers: ListedServer[];
  /** When frag16.com made the list, or 0 before any fetch worked. */
  generatedAt: number;
  /** Why the last fetch failed, while the list shown is an older one (or none). */
  error?: string;
};

type Fetch = (url: string, init: { signal: AbortSignal; headers: Record<string, string> }) => Promise<Response>;

export function createServerList({
  fetch,
  now = Date.now,
  url = LIST_URL,
}: {
  fetch: Fetch;
  now?: () => number;
  url?: string;
}) {
  let last: { at: number; result: ListResult } | undefined;
  let pending: Promise<ListResult> | undefined;

  async function load(): Promise<ListResult> {
    const kept = last?.result ?? { servers: [], generatedAt: 0 };
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { accept: "application/json" },
      });
      if (!response.ok) throw Error(`frag16.com answered ${response.status}.`);
      const list = ServerList.parse(await response.json());
      const result = { servers: list.servers, generatedAt: list.generatedAt };
      last = { at: now(), result };
      return result;
    } catch (error) {
      const message =
        error instanceof Error && error.name === "TimeoutError"
          ? "frag16.com didn't answer."
          : error instanceof Error && error.message.startsWith("frag16.com")
            ? error.message
            : "Couldn't reach frag16.com.";
      // A failed fetch waits as long as a good one before the next try.
      last = { at: now(), result: { ...kept, error: message } };
      return last.result;
    }
  }

  return {
    /** The list: the one fetched in the last 30 seconds, or a new fetch. `refresh` (the Refresh button) asks sooner. */
    get(refresh = false): Promise<ListResult> {
      const age = last ? now() - last.at : Infinity;
      if (last && age < (refresh ? REFRESH_MIN_MS : LIST_FRESH_MS)) return Promise.resolve(last.result);
      pending ??= load().finally(() => (pending = undefined));
      return pending;
    },
    /** When a Refresh may fetch again, in this computer's milliseconds: now, before any fetch. */
    refreshAt(): number {
      return last ? last.at + REFRESH_MIN_MS : 0;
    },
    /** The listed server at `address` (ip:port), from the list as last fetched. */
    find(address: string): ListedServer | undefined {
      return last?.result.servers.find((s) => s.address === address);
    },
  };
}

/** What the host reads of the list. */
export type ServerListSource = Pick<ReturnType<typeof createServerList>, "get" | "refreshAt">;
