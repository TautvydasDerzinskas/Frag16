// Loopback is a browser secure context. Serve only the test page and the public certificate fingerprint.

import { createReadStream } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

const root = join(import.meta.dirname, "../../../apps/server/.runtime/webtransport");
createServer((req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.headers.host !== "127.0.0.1:4175") return res.writeHead(403).end();
  if (req.method === "POST" && req.url === "/log" && req.headers.origin === "http://127.0.0.1:4175") {
    req.once("data", (chunk) => console.log(JSON.stringify(String(chunk).slice(0, 350))));
    return res.writeHead(204).end();
  }
  const path = new URL(req.url ?? "/", "http://local").pathname;
  if (path === "/local" || path === "/docker") {
    const port = path === "/docker" ? 27117 : 27116;
    return void fetch(`http://127.0.0.1:${port}/servers/27115/frag16/status?nonce=abcdefghijklmnopqrstuvwxyz`)
      .then((r) => r.text())
      .then(
        (text) => res.end(text),
        () => res.writeHead(502).end(),
      );
  }
  if (path === "/done") return res.end("Frag16 WebTransport test finished. You can close this tab.");
  if (path !== "/" && path !== "/page.js" && !/^\/build\/(?:engine|files)\/[a-zA-Z0-9_/-]+\.(?:wasm|pk3)$/.test(path))
    return res.writeHead(404).end();
  res.setHeader(
    "Content-Type",
    path === "/" ? "text/html" : path === "/page.js" ? "text/javascript" : "application/octet-stream",
  );
  createReadStream(join(root, "site", path === "/" ? "index.html" : path))
    .on("error", () => res.writeHead(404).end())
    .pipe(res);
}).listen(4175, "127.0.0.1", () => console.log("http://127.0.0.1:4175/"));
