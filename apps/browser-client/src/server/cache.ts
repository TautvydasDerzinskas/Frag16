// What a shared cache in front of the service (Cloudflare, which proxies play.frag16.com) may keep. A game file's
// address names its hash (`?h=<sha256>`, packages/protocol contentUrl), so the bytes at one address never change: a
// shared cache may keep those for a year, and the service then sends each file about once for each of the cache's
// places, not once for each player. Everything else (a map's file list, a server's state, a refusal) is fresh on every
// request.
//
// A file is marked to keep only when it is what its address names, for the page the cache will give it to:
// - Its bytes hash to the address's `h`. A wrong hash, or a server's file that changed since its list was made, is
//   sent but not kept. The file is opened once, and hashed and sent from that one handle: a server's file replaced in
//   between (renamed over, apps/client server-files.ts) can't go out under the old one's hash.
// - The service has one page (FRAG16_ORIGINS) and that page asked. A shared cache keeps one copy of an address for
//   every request, whatever its Origin, with the Access-Control-Allow-Origin that copy was sent with: a copy sent to
//   anyone else would stop the page reading that file until the copy expires.
import { createHash } from "node:crypto";
import { type FileHandle, open } from "node:fs/promises";
import type { OutgoingHttpHeaders, ServerResponse } from "node:http";
import { pipeline } from "node:stream/promises";
import { type ContentReply, contentType, sendContent } from "@frag16/content/node";

/** A year, and never changing: what a shared cache may do with a file that is what its address names. */
export const KEEP = "public, max-age=31536000, immutable";
/** Asked for again on every request. */
export const FRESH = "no-cache";

const sha256 = (data: Uint8Array): string => createHash("sha256").update(data).digest("hex");

/** The Cache-Control for bytes hashing to `served`, at an address naming `asked`, sent to a page a cache may serve. */
export const cacheControl = (asked: string | null, served: string, keepable: boolean): string =>
  keepable && asked !== null && asked === served ? KEEP : FRESH;

/** Whether a shared cache may keep an answer to `origin`: the service has one page, and it asked. */
export const keepableFor = (origins: readonly string[], origin: string | undefined): boolean =>
  origins.length === 1 && origin === origins[0];

/** What the service knows about an open file: its hash, its size, and its bytes when it read them to hash them. */
export type HashedFile = { sha256: string; size: number; data?: Buffer };

/** Each file's SHA-256, worked out once for each version of it (its inode, size and time). */
export function createFileHashes(limit = 50_000) {
  const known = new Map<string, { version: string; sha256: string }>();
  return {
    async of(file: string, handle: FileHandle): Promise<HashedFile> {
      const { dev, ino, size, mtimeMs } = await handle.stat();
      const version = `${dev}:${ino}:${size}:${mtimeMs}`;
      const hit = known.get(file);
      if (hit?.version === version) return { sha256: hit.sha256, size };
      const data = await handle.readFile();
      const hash = sha256(data);
      // Each server's files come and go: forgetting them all now and then is cheaper than tracking which went.
      if (known.size >= limit) known.clear();
      known.set(file, { version, sha256: hash });
      return { sha256: hash, size: data.length, data };
    },
  };
}

export type FileHashes = ReturnType<typeof createFileHashes>;

export type CacheableOptions = {
  /** The headers every answer has (CORS for the page that asked). */
  headers: OutgoingHttpHeaders;
  /** The hash the request's address names (`h`), or null. */
  asked: string | null;
  /** Whether a shared cache may keep this answer: keepableFor. */
  keepable: boolean;
  hashes: FileHashes;
};

/** Answers a content request as sendContent does, and says which answers a shared cache may keep (see above). */
export async function sendCacheable(
  res: ServerResponse,
  reply: ContentReply,
  options: CacheableOptions,
): Promise<void> {
  const { headers, asked, keepable, hashes } = options;
  if (reply.kind === "bytes")
    return sendContent(res, reply, { ...headers, "Cache-Control": cacheControl(asked, sha256(reply.data), keepable) });
  if (reply.kind !== "file") return sendContent(res, reply, { ...headers, "Cache-Control": FRESH });

  let handle: FileHandle;
  try {
    handle = await open(reply.file);
  } catch {
    return sendContent(res, { kind: "missing" }, { ...headers, "Cache-Control": FRESH });
  }
  try {
    const file = await hashes.of(reply.file, handle);
    res.writeHead(200, {
      ...headers,
      "Cache-Control": cacheControl(asked, file.sha256, keepable),
      "Content-Type": contentType(reply.file),
      "Content-Length": file.size,
    });
    if (file.data) return void res.end(file.data);
    // A player who leaves mid-file ends the stream: that isn't the service's error.
    await pipeline(handle.createReadStream({ start: 0, autoClose: false }), res).catch(() => res.destroy());
  } finally {
    await handle.close();
  }
}
