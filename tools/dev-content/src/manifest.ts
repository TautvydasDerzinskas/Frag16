// The dev content server's content (packages/content ContentHost): the local game folder, the engine and client
// builds, and the dev game server's own files. Outpost's play page serves the same from its Docker image.
import { join } from "node:path";
import { createContentHost, pluginPrecache } from "@outpost/content/node";
import type { EngineModuleName } from "@outpost/protocol";
import { catalog } from "../../../apps/outpost/src/main/amxx.ts";
import { BASE_LIST, ENGINE_DIR, GAME_DIR, SERVER_DIR, VENDOR_DIR } from "./paths.js";

export const ENGINE_FILES: Record<EngineModuleName, string> = {
  xash: join(ENGINE_DIR, "xash.wasm"),
  filesystem: join(ENGINE_DIR, "filesystem_stdio.wasm"),
  render: join(ENGINE_DIR, "libref_webgl2.wasm"),
  menu: join(VENDOR_DIR, "cl_dlls", "menu_emscripten_wasm32.wasm"),
  client: join(VENDOR_DIR, "cl_dlls", "client_emscripten_wasm32.wasm"),
  server: join(VENDOR_DIR, "dlls", "cs_emscripten_wasm32.wasm"),
};

export const content = createContentHost({
  game: GAME_DIR,
  server: SERVER_DIR,
  engine: ENGINE_FILES,
  extras: {
    "valve/extras.pk3": join(ENGINE_DIR, "valve", "extras.pk3"),
    "cstrike/extras.pk3": join(VENDOR_DIR, "extras.pk3"),
  },
  base: BASE_LIST,
  precache: () => pluginPrecache(SERVER_DIR, catalog),
});
