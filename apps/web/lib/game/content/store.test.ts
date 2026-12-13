import { afterEach, describe, expect, it, vi } from "vitest";
import { openStore } from "./store";

/** Cache Storage in memory: the caches it holds by name, each a map of URL to bytes. */
function fakeCaches(names: string[]) {
  const held = new Map(names.map((name) => [name, new Map<string, Response>()]));
  return {
    held,
    open: async (name: string) => {
      const cache = held.get(name) ?? new Map<string, Response>();
      held.set(name, cache);
      return {
        keys: async () => [...cache.keys()].map((url) => new Request(new URL(url, "http://page"))),
        match: async (url: string) => cache.get(url)?.clone(),
        put: async (url: string, res: Response) => void cache.set(url, res),
      };
    },
    delete: async (name: string) => held.delete(name),
  };
}

describe("the game files kept on this device", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("drops the cache from before the rename, and keeps files in the new one", async () => {
    const caches = fakeCaches(["outpost-content-v1", "other-site"]);
    vi.stubGlobal("caches", caches);
    const store = await openStore();
    await store.put("abc", new Uint8Array([1, 2, 3]));
    expect([...caches.held.keys()].sort()).toEqual(["frag16-content-v1", "other-site"]);
    expect(await store.hashes()).toEqual(new Set(["abc"]));
    expect(await store.get("abc")).toEqual(new Uint8Array([1, 2, 3]));
  });
});
