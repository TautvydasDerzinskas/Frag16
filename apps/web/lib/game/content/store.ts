// Game files kept on this device, one entry per content hash, in Cache Storage. Joining a server only
// downloads hashes the device doesn't have yet, so a return visit (or another server on the same game
// files) downloads nothing.

const CACHE = "frag16-content-v1";
const PREFIX = "/__frag16-content/";
/** The cache's name before the rename from Outpost. Its files download once more, into the new one; it goes. */
const LEGACY_CACHE = "outpost-content-v1";

export type ContentStore = {
  /** Hashes already on this device. */
  hashes(): Promise<Set<string>>;
  get(sha256: string): Promise<Uint8Array | undefined>;
  /** Stores bytes; a full disk or a private window just means no caching. */
  put(sha256: string, data: Uint8Array): Promise<void>;
};

function memoryStore(): ContentStore {
  const map = new Map<string, Uint8Array>();
  return {
    hashes: async () => new Set(map.keys()),
    get: async (sha256) => map.get(sha256),
    put: async (sha256, data) => void map.set(sha256, data),
  };
}

/** Writes to the device's cache can fail (quota, private browsing); downloads go on without it. */
let warned = false;
function warnOnce(error: unknown): void {
  if (warned) return;
  warned = true;
  console.warn("[game] caching game files on this device failed; they will download again next time:", error);
}

export async function openStore(): Promise<ContentStore> {
  if (typeof caches === "undefined") return memoryStore();
  void caches.delete(LEGACY_CACHE).catch(() => false);
  let cache: Cache;
  try {
    cache = await caches.open(CACHE);
  } catch (error) {
    warnOnce(error);
    return memoryStore();
  }
  return {
    async hashes() {
      const keys = await cache.keys();
      return new Set(keys.map((r) => new URL(r.url).pathname.slice(PREFIX.length)));
    },
    async get(sha256) {
      const hit = await cache.match(PREFIX + sha256);
      return hit ? new Uint8Array(await hit.arrayBuffer()) : undefined;
    },
    async put(sha256, data) {
      try {
        await cache.put(
          PREFIX + sha256,
          new Response(data as Uint8Array<ArrayBuffer>, { headers: { "Content-Type": "application/octet-stream" } }),
        );
      } catch (error) {
        warnOnce(error);
      }
    },
  };
}

/** Asks the browser not to clear the game files under storage pressure. Granted silently in most browsers. */
export async function keepOnDevice(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
