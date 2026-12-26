// The launch used where AMX Mod X isn't built: a plain dedicated server, configured as Frag16 Server's own plan
// configures it, so settings such as the server name still apply.
import type { Launch } from "../../../apps/server/src/games/driver.ts";
import { engineProcess } from "../../../apps/server/src/games/cs16/launch.ts";
import type { Settings } from "../../../apps/server/src/shared/types.ts";

export type PlainServer = { engine: string; gameDir: string; port: number; map: string } & Pick<
  Settings,
  "name" | "rules" | "bots" | "slots"
>;
/** Frag16 Server's bots.prepareBots: sets YaPB up and returns the arguments that load it. */
type PrepareBots = (root: string, settings: Pick<Settings, "bots">, metamod: boolean) => string[];

/**
 * `writeConfig` is Frag16 Server's own (launch.writeConfig): it writes server.cfg, which sets the hostname, the game rules
 * and no limit on joins from one address, where the bridge's players all come from.
 * `prepareBots` is too; without Metamod, YaPB loads as the game library and loads the game.
 */
export function plainLaunch(
  server: PlainServer,
  writeConfig: (root: string, config: Pick<Settings, "name" | "rules" | "listed">) => void,
  prepareBots: PrepareBots,
): Launch {
  // A development server is never listed on the master servers.
  writeConfig(server.engine, { ...server, listed: false });
  const { file, env } = engineProcess(server.engine);
  return {
    file,
    args: [
      ...prepareBots(server.engine, server, false),
      "-dedicated",
      "-nowriteconfig",
      "-noip6",
      "-ip",
      "127.0.0.1",
      "-port",
      String(server.port),
      "-rodir",
      server.gameDir,
      "-game",
      "cstrike",
      "+sv_lan",
      "1",
      "+public",
      "0",
      "+maxplayers",
      String(server.slots),
      "+map",
      server.map,
    ],
    options: { cwd: server.engine, env },
  };
}
