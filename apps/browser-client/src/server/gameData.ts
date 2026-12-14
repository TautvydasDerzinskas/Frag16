// Valve's game data, which the service sends players for each map: a folder holding valve/ and cstrike/. Never in the
// image. On the first start the service downloads it into its volume with SteamCMD (app 90 with Counter-Strike, signed
// in anonymously), with Frag16 Server's own runner (apps/server steam.ts); after that it's there. A host may mount a
// folder that holds it instead.
import { hasGameData } from "../../../server/src/main/game-folder.ts";
import { downloadGame } from "../../../server/src/main/steam.ts";
import type { Progress } from "../../../server/src/shared/types.ts";

type Log = (line: string) => void;

/** How often a download's progress is logged, at most, in milliseconds. */
const PROGRESS_EVERY_MS = 15_000;

/** A progress line for the log: the stage and how far, in percent. */
export function progressLine({ stage, done, total }: Progress): string {
  return `Steam: ${stage}, ${Math.floor((100 * done) / Math.max(total, 1))}%`;
}

/**
 * Resolves once `game` holds the game data, downloading it with `steamcmd` when it doesn't. Throws when there's none
 * and no SteamCMD to get it, or SteamCMD didn't finish.
 */
export async function prepareGameData({
  game,
  steamcmd,
  log,
  signal = new AbortController().signal,
  download = downloadGame,
}: {
  game: string;
  steamcmd: string | undefined;
  log: Log;
  signal?: AbortSignal;
  download?: typeof downloadGame;
}): Promise<void> {
  if (hasGameData(game)) return;
  if (!steamcmd)
    throw Error(`No game data in ${game}. Mount a folder that holds valve and cstrike there, or set FRAG16_STEAMCMD.`);
  let logged = 0;
  await download(
    [steamcmd],
    game,
    (line) => log(line),
    signal,
    (progress) => {
      if (!progress || Date.now() - logged < PROGRESS_EVERY_MS) return;
      logged = Date.now();
      log(progressLine(progress));
    },
  );
}
