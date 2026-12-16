// The content protocol over HTTP: manifest.json, engine/, files/ and custom/ under a content base URL, answered from a
// ContentHost. Node only.
import { createReadStream, statSync } from "node:fs";
import type { OutgoingHttpHeaders, ServerResponse } from "node:http";
import type { ContentHost } from "./host";

/** What a request under the content base asks for. */
export type ContentReply =
  | { kind: "json"; body: unknown }
  | { kind: "file"; file: string }
  | { kind: "bytes"; data: Uint8Array }
  | { kind: "missing" };

/** The reply to a request for `path` (relative to the content base, decoded) with its query string. */
export function contentReply(host: ContentHost<unknown>, path: string, query: URLSearchParams): ContentReply {
  if (path === "manifest.json") {
    const manifest = host.manifest(query.get("map") ?? "");
    return manifest ? { kind: "json", body: manifest } : { kind: "missing" };
  }
  const slash = path.indexOf("/");
  const [kind, rest] = [path.slice(0, slash), path.slice(slash + 1)];
  let file: string | undefined;
  if (slash < 0) file = undefined;
  else if (kind === "engine") file = host.engineFile(rest.replace(/\.wasm$/, ""));
  else if (kind === "files") {
    // A trimmed texture WAD is asked for by its game path and the hash the manifest gave it.
    const wad = host.trimmedWad(query.get("h") ?? "");
    if (wad) return { kind: "bytes", data: wad };
    file = host.gameFile(rest);
  } else if (kind === "custom") file = host.serverFile(rest);
  return file ? { kind: "file", file } : { kind: "missing" };
}

const TYPES: Record<string, string> = { ".wasm": "application/wasm" };

/** The Content-Type a file of the content protocol is sent with. */
export const contentType = (file: string): string =>
  TYPES[file.slice(file.lastIndexOf("."))] ?? "application/octet-stream";

/** Answers a content request on `res`, with `headers` added to every response. */
export function sendContent(res: ServerResponse, reply: ContentReply, headers: OutgoingHttpHeaders = {}): void {
  const send = (status: number, type: string, body: string | Uint8Array) => {
    res.writeHead(status, { ...headers, "Content-Type": type, "Content-Length": Buffer.byteLength(body) });
    res.end(body);
  };
  switch (reply.kind) {
    case "json":
      return send(200, "application/json; charset=utf-8", JSON.stringify(reply.body));
    case "bytes":
      return send(200, "application/octet-stream", reply.data);
    case "missing":
      return send(404, "text/plain; charset=utf-8", "Not found");
    case "file": {
      const size = statSync(reply.file, { throwIfNoEntry: false })?.size;
      if (size === undefined) return send(404, "text/plain; charset=utf-8", "Not found");
      res.writeHead(200, { ...headers, "Content-Type": contentType(reply.file), "Content-Length": size });
      createReadStream(reply.file)
        .on("error", () => res.destroy())
        .pipe(res);
    }
  }
}
