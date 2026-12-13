// The launch used where AMX Mod X isn't built: a plain dedicated server, configured as Outpost's own plan
// configures it, so settings such as the server name still apply.
import { join } from "node:path";
import type { Launch } from "../../../apps/outpost/src/main/launch.ts";
import type { Settings } from "../../../apps/outpost/src/shared/types.ts";

type Config = Pick<Settings, "name" | "rules">;
export type PlainServer = { engine: string; gameDir: string; port: number; map: string } & Config;

/** `writeConfig` is Outpost's own (launch.writeConfig): it writes server.cfg, which sets the hostname and game rules. */
export function plainLaunch(server: PlainServer, writeConfig: (root: string, config: Config) => void): Launch {
  writeConfig(server.engine, server);
  return {
    file: join(server.engine, "xash3d"),
    args: ["-dedicated", "-nowriteconfig", "-noip6", "-ip", "127.0.0.1", "-port", String(server.port), "-rodir", server.gameDir,
      "-game", "cstrike", "+sv_lan", "1", "+public", "0", "+maxplayers", "12", "+map", server.map],
    options: { cwd: server.engine, env: { ...process.env, DYLD_LIBRARY_PATH: server.engine, DYLD_FRAMEWORK_PATH: server.engine } },
  };
}
