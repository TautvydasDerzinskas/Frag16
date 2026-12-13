// Design C's loading screen: the map's name large over a dark field, and a strip along the bottom with
// the server, a segmented progress bar per stage, and who you join as.
import Link from "next/link";
import { megabytes, type Stage, stages, stageWeights } from "@/lib/game/content/plan";
import type { JoinStatus } from "@/lib/game/session";
import type { GameServerInfo } from "./GameScreen";
import css from "./GameScreen.module.scss";

const labels: Record<Stage, string> = { engine: "Engine", files: "Game files", map: "Map", connect: "Connect" };

const tips = [
  "Game files stay on this device, so the next join starts in seconds.",
  "Press Esc during the match to pause or leave.",
  "Your name, kills and rounds count towards the leaderboards when you're logged in.",
];

type Props = {
  server: GameServerInfo;
  status: JoinStatus;
  name: string;
  guest: boolean;
  loginHref: string;
  /** Where Cancel goes. */
  exitHref: string;
};

/** The loading screen's field and map name alone: what shows behind the play setup window, before anything loads. */
export function MapBackdrop({ map }: { map: string }) {
  return (
    <div className={css.loading} aria-hidden="true">
      <div className={css.bigmap}>
        <b>{map}</b>
      </div>
    </div>
  );
}

export function LoadingView({ server, status, name, guest, loginHref, exitHref }: Props) {
  const tip = tips[server.map.length % tips.length];
  const current = status.stage === "playing" ? "connect" : status.stage;
  const detail =
    status.toDownload > 0 && status.downloaded < status.toDownload
      ? `${status.detail}: ${megabytes(status.downloaded)} of ${megabytes(status.toDownload)} MB`
      : status.detail;
  return (
    <div className={css.loading} role="status" aria-live="polite" aria-label={`Joining ${server.name}`}>
      <div className={css.bigmap}>
        <b>{server.map}</b>
        <span>{tip}</span>
      </div>
      <div className={css.strip}>
        <div className={css.srv}>
          <b>{server.name}</b>
          <small>
            {[
              server.region,
              server.slots ? `${server.players}/${server.slots} players` : null,
              server.amxx ? "AMX Mod X" : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </div>
        <div>
          <div
            className={css.segs}
            style={{ gridTemplateColumns: stages.map((s) => `${stageWeights[s]}fr`).join(" ") }}
          >
            {stages.map((s) => (
              <span key={s} className={`bar${status.progress[s] >= 1 ? " " + css.done : ""}`}>
                <i style={{ width: `${Math.round(status.progress[s] * 100)}%` }} />
              </span>
            ))}
          </div>
          <div
            className={css.seglab}
            style={{ gridTemplateColumns: stages.map((s) => `${stageWeights[s]}fr`).join(" ") }}
          >
            {stages.map((s) => (
              <span key={s} className={s === current ? css.on : undefined}>
                {labels[s]}
                {s === current && status.progress[s] > 0 && status.progress[s] < 1
                  ? ` ${Math.floor(status.progress[s] * 100)}%`
                  : ""}
              </span>
            ))}
          </div>
          <div className={css.detail}>{detail}</div>
        </div>
        <div className={css.who}>
          <small>You join as</small>
          <b>{name}</b>
          {guest && (
            <a className="btn" href={loginHref}>
              Log in
            </a>
          )}
          <Link className="btn" href={exitHref}>
            Cancel
          </Link>
        </div>
      </div>
    </div>
  );
}
