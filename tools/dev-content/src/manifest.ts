// The dev content server's content (packages/content ContentHost): the local game folder, the engine and client
// builds, and the dev game server's own files. Frag16 Server's play page serves the same from its Docker image.
import { buildFiles, createContentHost, pluginPrecache } from "@frag16/content/node";
import { catalog } from "../../../apps/server/src/games/cs16/amxx.ts";
import { BASE_LIST, ENGINE_DIR, GAME_DIR, SERVER_DIR, VENDOR_DIR } from "./paths.js";

export const content = createContentHost({
  game: GAME_DIR,
  server: SERVER_DIR,
  ...buildFiles({ engine: ENGINE_DIR, client: VENDOR_DIR }),
  base: BASE_LIST,
  precache: () => pluginPrecache(SERVER_DIR, catalog),
});
