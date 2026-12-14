// Game files (design/game-client.html, option B): what the first run needs before anything else. With Half-Life from
// Steam, or a folder chosen before, only the map pack is missing, and it comes on its own. Without the game, the
// player picks: SteamCMD downloads it, or a folder of theirs holds it. The install runs in a strip at the bottom.
import type { ClientApi, GameFilesStatus } from "../../shared/api";
import { Backdrop } from "./Backdrop";
import { installLine } from "./format";
import css from "./Launcher.module.scss";

type Props = {
  api: ClientApi;
  status: GameFilesStatus;
  /** Why the last action failed (a folder without the game, say), until the next. */
  problem: string | null;
  onProblem: (message: string | null) => void;
};

export function FilesScreen({ api, status, problem, onProblem }: Props) {
  const act = (action: () => Promise<unknown>) => {
    onProblem(null);
    action().catch((error: unknown) => onProblem(error instanceof Error ? error.message : String(error)));
  };
  const failed = status.note?.level === "error" ? status.note.message : null;
  const line = status.installing && installLine(status.installing);

  return (
    <>
      <Backdrop map="de_dust2" dim />
      <div className={css.center}>
        <h1 className={css.title}>Game files</h1>
        <p className={css.sub}>Counter-Strike 1.6 plays with Valve&apos;s own files, fetched once for every server.</p>
        {!status.installing && (
          <div className={`${css.glass} ${css.card}`}>
            {status.game ? (
              <p>
                Half-Life is {status.game.from === "steam" ? "in your Steam library" : "here"}. Frag16&apos;s map pack
                is still to come, about 106 MB.
              </p>
            ) : (
              <>
                <p>
                  <b>Download from Steam.</b> About 600 MB, into Frag16&apos;s own folder. Signed in anonymously: no
                  Steam account needed. A download stopped half way carries on next time.
                </p>
                <p className={css.muted}>
                  Or use a Half-Life folder on this computer, the one that holds <code>valve</code> and{" "}
                  <code>cstrike</code>.
                </p>
              </>
            )}
            {(failed ?? problem) && (
              <p className={css.problem} role="alert">
                {problem ?? failed}
              </p>
            )}
            <div className={css.actions}>
              <span className={css.muted}>{status.game ? "" : "Needs about 1.5 GB free"}</span>
              {!status.game && (
                <button type="button" className="btn" onClick={() => act(() => api.gameFiles.choose())}>
                  Choose folder…
                </button>
              )}
              <button type="button" className="btn primary lg" onClick={() => act(() => api.gameFiles.install())}>
                {failed ? "Try again" : "Download"}
              </button>
            </div>
          </div>
        )}
      </div>
      {line && (
        <div className={css.strip} role="status">
          <div className={css.stripRow}>
            <span>{line.text}</span>
            <button type="button" className="btn" onClick={() => act(() => api.gameFiles.stop())}>
              Stop
            </button>
          </div>
          <div className={css.track}>
            <i style={{ width: `${Math.round((line.done ?? 0) * 100)}%` }} />
          </div>
        </div>
      )}
    </>
  );
}
