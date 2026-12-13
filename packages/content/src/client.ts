// The Counter-Strike client build (cs16-client) the web client runs, pinned by SHA-256. The package was unpublished
// from npm on 2026-09-08 and its source repository is gone, so jsDelivr's cached copy is the only source; the pins
// make sure we keep using the exact bytes we tested. GPL: the matching source must be offered when we ship it.
// Node only.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const CS16_VERSION = "0.1.2";

export type PinnedFile = { path: string; size: number; sha256: string };

export const CS16_FILES: readonly PinnedFile[] = [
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

const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

/** Why `data` isn't the pinned file, or undefined when it is. */
export function pinMismatch(pin: PinnedFile, data: Uint8Array): string | undefined {
  if (data.length !== pin.size) return `${pin.path}: ${data.length} bytes, expected ${pin.size}`;
  const hash = sha256(data);
  return hash === pin.sha256 ? undefined : `${pin.path}: sha256 ${hash}, expected ${pin.sha256}`;
}

type FetchOptions = {
  /** The files to fetch: the client's by default. */
  pins?: readonly PinnedFile[];
  /** Fetches one file's bytes by its path: from jsDelivr by default. */
  download?: (path: string) => Promise<Uint8Array>;
};

/**
 * Puts the pinned client files in `dir`, downloading those it lacks or that differ, and throws if a download isn't
 * the pinned file.
 */
export async function fetchClient(
  dir: string,
  { pins = CS16_FILES, download = jsDelivr }: FetchOptions = {},
): Promise<void> {
  for (const pin of pins) {
    const file = join(dir, pin.path);
    if (existsSync(file) && !pinMismatch(pin, readFileSync(file))) continue;
    const data = await download(pin.path);
    const wrong = pinMismatch(pin, data);
    if (wrong) throw new Error(`The Counter-Strike client download isn't the pinned file. ${wrong}`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, data);
  }
}

async function jsDelivr(path: string): Promise<Uint8Array> {
  const url = `https://cdn.jsdelivr.net/npm/cs16-client@${CS16_VERSION}/dist/cstrike/${path}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}
