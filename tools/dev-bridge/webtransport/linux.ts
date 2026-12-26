// Start the same local-only engine as dev:server, using the Linux runtime inside the temporary container.
import { spawn } from "node:child_process";
import { prepareBots } from "../../../apps/server/src/games/cs16/bots.ts";
import { writeConfig } from "../../../apps/server/src/games/cs16/launch.ts";
import { defaultBots, defaultRules } from "../../../apps/server/src/games/cs16/options.ts";
import { plainLaunch } from "../src/plain";

const launch = plainLaunch(
  {
    engine: "/lab/engine",
    gameDir: "/game",
    port: 27115,
    map: "de_dust2",
    name: "Frag16 WebTransport",
    slots: 12,
    rules: defaultRules(),
    bots: { ...defaultBots(), enabled: true, fill: 3 },
  },
  writeConfig,
  prepareBots,
);
const game = spawn(launch.file, launch.args, { ...launch.options, stdio: "inherit" });
game.on("exit", (code) => process.exit(code ?? 1));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => game.kill(signal));
