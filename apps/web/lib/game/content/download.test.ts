import { afterEach, describe, expect, it, vi } from "vitest";
import { download, IntegrityError, sha256Hex } from "./download";
import type { Item } from "./plan";
import type { ContentStore } from "./store";

const bytes = (text: string) => new TextEncoder().encode(text);

async function item(path: string, data: Uint8Array, overrides: Partial<Item> = {}): Promise<Item> {
  return {
    target: { kind: "file", path },
    stage: "files",
    sha256: await sha256Hex(data),
    size: data.length,
    url: `f/${path}`,
    cached: false,
    ...overrides,
  };
}

function memoryStore(seed: Record<string, Uint8Array> = {}): ContentStore & { saved: Map<string, Uint8Array> } {
  const saved = new Map(Object.entries(seed));
  return {
    saved,
    hashes: async () => new Set(saved.keys()),
    get: async (h) => saved.get(h),
    put: async (h, d) => void saved.set(h, d),
  };
}

/** Serves `files` by URL, split into two chunks so the streaming path is exercised. */
function serve(files: Record<string, Uint8Array>) {
  const fetch = vi.fn(async (url: string) => {
    const data = files[url];
    if (!data) return new Response(null, { status: 404 });
    const half = Math.floor(data.length / 2);
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(data.slice(0, half));
        c.enqueue(data.slice(half));
        c.close();
      },
    });
    return new Response(body);
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

const run = (items: Item[], store: ContentStore, onItem = vi.fn()) =>
  download(items, { base: "http://content/", store, signal: new AbortController().signal, onBytes: () => {}, onItem });

afterEach(() => vi.unstubAllGlobals());

describe("content download", () => {
  it("checks files on a page without Web Crypto, as on Frag16 Server's play page over plain HTTP", async () => {
    // SHA-256 of "abc", from FIPS 180-2.
    expect(await sha256Hex(bytes("abc"), undefined)).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    const data = bytes("map bytes");
    const it1 = await item("cstrike/maps/de_dust2.bsp", data);
    serve({ "http://content/f/cstrike/maps/de_dust2.bsp": data });
    vi.stubGlobal("crypto", { getRandomValues: crypto.getRandomValues.bind(crypto) });
    const onItem = vi.fn();
    await run([it1], memoryStore(), onItem);
    expect(onItem).toHaveBeenCalledWith(it1, data);
  });

  it("verifies, stores and hands on each downloaded file", async () => {
    const data = bytes("model bytes");
    const it1 = await item("cstrike/models/a.mdl", data);
    serve({ "http://content/f/cstrike/models/a.mdl": data });
    const store = memoryStore();
    const onItem = vi.fn();
    await run([it1], store, onItem);
    expect(onItem).toHaveBeenCalledWith(it1, data);
    expect(store.saved.get(it1.sha256)).toEqual(data);
  });

  it("fetches a file of the page's own build from its base, not the content host", async () => {
    const data = bytes("engine bytes");
    const built = await item("cstrike/extras.pk3", data, { base: "https://frag16.com/play/build" });
    serve({ "https://frag16.com/play/build/f/cstrike/extras.pk3": data });
    const onItem = vi.fn();
    await run([built], memoryStore(), onItem);
    expect(onItem).toHaveBeenCalledWith(built, data);
  });

  it("reads cached files from the device without fetching", async () => {
    const data = bytes("cached sound");
    const cached = await item("cstrike/sound/a.wav", data, { cached: true });
    const fetch = serve({});
    const onItem = vi.fn();
    await run([cached], memoryStore({ [cached.sha256]: data }), onItem);
    expect(fetch).not.toHaveBeenCalled();
    expect(onItem).toHaveBeenCalledWith(cached, data);
  });

  it("rejects a file whose bytes don't match its checksum, and doesn't store it", async () => {
    const good = await item("cstrike/maps/de_dust2.bsp", bytes("the real map"));
    serve({ "http://content/f/cstrike/maps/de_dust2.bsp": bytes("a forged map") });
    const store = memoryStore();
    await expect(run([good], store)).rejects.toThrow(IntegrityError);
    expect(store.saved.size).toBe(0);
  });

  it("rejects a file that is shorter or longer than the manifest says", async () => {
    const data = bytes("twelve bytes");
    serve({ "http://content/f/short": data.slice(0, 5), "http://content/f/long": bytes("twelve bytes and more") });
    await expect(run([await item("short", data, { url: "f/short" })], memoryStore())).rejects.toThrow(/incomplete/);
    await expect(run([await item("long", data, { url: "f/long" })], memoryStore())).rejects.toThrow(
      /larger than expected/,
    );
  });

  it("fails with the HTTP status when the server doesn't have a file", async () => {
    serve({});
    await expect(run([await item("cstrike/missing.spr", bytes("x"))], memoryStore())).rejects.toThrow(/HTTP 404/);
  });
});
