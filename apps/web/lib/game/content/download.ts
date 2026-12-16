// Fetches the files of a join plan with a few parallel downloads, verifies each against its SHA-256,
// keeps it on the device, and hands the bytes on. Cached files come straight from the device.
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { Transport } from "../transport/types";
import type { Item } from "./plan";
import type { ContentStore } from "./store";

export class IntegrityError extends Error {
  override name = "IntegrityError";
}

/**
 * A file's SHA-256 in hex. Browsers give Web Crypto only to secure pages (HTTPS or localhost); Frag16 Server's Docker
 * image serves its play page over plain HTTP, so on another address the hash is worked out in JavaScript instead.
 */
export async function sha256Hex(data: Uint8Array, subtle = globalThis.crypto?.subtle): Promise<string> {
  if (!subtle) return bytesToHex(sha256(data));
  const digest = await subtle.digest("SHA-256", data as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Streams one file, reporting bytes as they arrive, and checks its size and hash. */
async function fetchVerified(
  url: string,
  item: Item,
  onBytes: (n: number) => void,
  signal: AbortSignal,
  fetchContent?: Transport["fetchContent"],
): Promise<Uint8Array> {
  const res = await (item.base ? fetch : (fetchContent ?? fetch))(url, { signal, cache: "no-store" });
  if (!res.ok || !res.body) throw new Error(`Download failed (HTTP ${res.status}): ${label(item)}`);
  const out = new Uint8Array(item.size);
  let at = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > out.length) throw new IntegrityError(`${label(item)} is larger than expected`);
    out.set(value, at);
    at += value.length;
    onBytes(value.length);
  }
  if (at !== item.size) throw new IntegrityError(`${label(item)} is incomplete (${at} of ${item.size} bytes)`);
  if ((await sha256Hex(out)) !== item.sha256) throw new IntegrityError(`${label(item)} doesn't match its checksum`);
  return out;
}

const label = (item: Item) => (item.target.kind === "module" ? `${item.target.name} module` : item.target.path);

export type DownloadOptions = {
  base: string;
  store: ContentStore;
  signal: AbortSignal;
  concurrency?: number;
  fetchContent?: Transport["fetchContent"];
  /** Bytes became available for `item` (downloaded or read from the device). */
  onBytes: (item: Item, bytes: number) => void;
  /** The file is complete and verified. May wait (the engine's file system isn't ready yet). */
  onItem: (item: Item, data: Uint8Array) => Promise<void> | void;
};

/** Loads every item, `concurrency` at a time, in plan order. Fails on the first error. */
export async function download(
  items: readonly Item[],
  { base, store, signal, fetchContent, concurrency = 8, onBytes, onItem }: DownloadOptions,
): Promise<void> {
  const queue = [...items];
  const folder = (url: string) => (url.endsWith("/") ? url : url + "/");
  async function worker(): Promise<void> {
    for (let item = queue.shift(); item; item = queue.shift()) {
      signal.throwIfAborted();
      let data = item.cached ? await store.get(item.sha256) : undefined;
      if (data) onBytes(item, data.length);
      else {
        // An item of the page's own build (plan.ts Builds) is under its base, the rest under the content host's.
        data = await fetchVerified(
          folder(item.base ?? base) + item.url,
          item,
          (n) => onBytes(item, n),
          signal,
          fetchContent,
        );
        await store.put(item.sha256, data);
      }
      await onItem(item, data);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
}
