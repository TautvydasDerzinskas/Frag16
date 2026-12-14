// Design C's loading screen: the map's name large over a dark field, or over the map's picture where the page has
// one, and a strip along the bottom with the server, a segmented progress bar per stage, and who you join as.
import Link from "next/link";
import { useState } from "react";
import { megabytes, type Stage, stages, stageWeights } from "@/lib/game/content/plan";
import type { JoinStatus } from "@/lib/game/session";
import type { GameServerInfo } from "./GameScreen";
import css from "./GameScreen.module.scss";
import { backdropOf, markShown, wasShown } from "./mapArt";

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
  /** Where the page serves map pictures from (@frag16/protocol/maps); without it, the plain field. */
  pictures?: string;
};

/**
 * The map's picture behind the name, under a scrim that keeps the name and the strip readable. It fades in once it
 * has loaded (at once if this page has shown it already); for a map without one, or if it fails, the plain field.
 */
function MapArt({ map, pictures }: { map: string; pictures?: string }) {
  const picture = backdropOf(map, pictures);
  const [state, setState] = useState<"loading" | "shown" | "failed">(() =>
    picture && wasShown(picture.src) ? "shown" : "loading",
  );
  if (!picture || state === "failed") return null;
  return (
    <div className={css.art} data-shown={state === "shown" ? "" : undefined}>
      <img
        className={css.picture}
        src={picture.src}
        width={picture.width}
        height={picture.height}
        alt=""
        decoding="async"
        onLoad={() => {
          markShown(picture.src);
          setState("shown");
        }}
        onError={() => setState("failed")}
      />
      <div className={css.scrim} />
    </div>
  );
}

/** The loading screen's field and map name alone: what shows behind the play setup window, before anything loads. */
export function MapBackdrop({ map, pictures }: { map: string; pictures?: string }) {
  return (
    <div className={css.loading} aria-hidden="true">
      <MapArt map={map} pictures={pictures} />
      <div className={css.bigmap}>
        <b>{map}</b>
      </div>
    </div>
  );
}

export function LoadingView({ server, status, name, guest, loginHref, exitHref, pictures }: Props) {
  const tip = tips[server.map.length % tips.length];
  const current = status.stage === "playing" ? "connect" : status.stage;
  const detail =
    status.toDownload > 0 && status.downloaded < status.toDownload
      ? `${status.detail}: ${megabytes(status.downloaded)} of ${megabytes(status.toDownload)} MB`
      : status.detail;
  return (
    <div className={css.loading} role="status" aria-live="polite" aria-label={`Joining ${server.name}`}>
      <MapArt map={server.map} pictures={pictures} />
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
