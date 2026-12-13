// Downloads the Counter-Strike client build (cs16-client) that the web client runs, and checks
// each file against a pinned SHA-256. The package was unpublished from npm on 2026-09-08 and its
// source repository is gone, so jsDelivr's cached copy is the only source; the pins make sure we
// keep using the exact bytes we tested. GPL: the matching source must be offered when we ship it.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { CS16_VERSION, VENDOR_DIR } from "./paths.js";

type Pinned = { path: string; size: number; sha256: string };

export const CS16_FILES: Pinned[] = [
  {
    path: "cl_dlls/client_emscripten_wasm32.wasm",
    size: 489444,
    sha256: "3a8b26a14ce562ab3bcfbf2a8f57c2822ae04c2a134caedbb03355003ea5ecf7",
  },
  {
    path: "cl_dlls/menu_emscripten_wasm32.wasm",
    size: 494161,
    sha256: "d5802742d32b9295efa7479114798c832248c758ee4474af0dafaa2773d7d086",
  },
  {
    path: "dlls/cs_emscripten_wasm32.wasm",
    size: 1323625,
    sha256: "9c838823ddec4f65986a0f8e715d7b22f01e2e9dc9de59fe03752bcdebdc0b97",
  },
  { path: "extras.pk3", size: 25111596, sha256: "49d5e00ce50ed01aace3a1c2035a2959c3f7e4457ca2b6c31d01e4cd2a7a5d69" },
];

const sha256 = (buf: Uint8Array) => createHash("sha256").update(buf).digest("hex");

async function main() {
  let failed = false;
  for (const f of CS16_FILES) {
    const dest = join(VENDOR_DIR, f.path);
    let buf: Uint8Array | undefined;
    if (existsSync(dest)) buf = readFileSync(dest);
    if (!buf || buf.length !== f.size || (f.sha256 && sha256(buf) !== f.sha256)) {
      const url = `https://cdn.jsdelivr.net/npm/cs16-client@${CS16_VERSION}/dist/cstrike/${f.path}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
      buf = new Uint8Array(await res.arrayBuffer());
    }
    const hash = sha256(buf);
    if (buf.length !== f.size) {
      console.error(`FAIL ${f.path}: ${buf.length} bytes, expected ${f.size}`);
      failed = true;
      continue;
    }
    if (f.sha256 && hash !== f.sha256) {
      console.error(`FAIL ${f.path}: sha256 ${hash}, expected ${f.sha256}`);
      failed = true;
      continue;
    }
    mkdirSync(dirname(dest), { recursive: true });
    if (!existsSync(dest) || readFileSync(dest).length !== buf.length) writeFileSync(dest, buf);
    console.log(`${f.sha256 ? "ok  " : "PIN "} ${f.path} ${hash}`);
  }
  if (failed) process.exit(1);
}

await main();
