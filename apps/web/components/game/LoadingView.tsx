// Design C's loading screen: the map's name large over the map's picture where the page has one, or over a survey grid
// with what kind of map it is (design/radar-extras.html, 1A), and a strip along the bottom with the server, a segmented
// progress bar per stage, and who you join as. It shows for a map change mid-match too, over the engine's console, as
// the next map loads (lib/game/mapChange).
import { mapKindLabel } from "@frag16/protocol/mapKind";
import Link from "next/link";
import { type CSSProperties, useState } from "react";
import { loadingArt } from "@/lib/game/loadingArt";
import { megabytes, progressPercent, type Stage, stages, stageWeights } from "@/lib/game/content/plan";
import type { JoinStatus } from "@/lib/game/session";
import type { GameServerInfo } from "./GameScreen";
import { CsdmTitle } from "./CsdmTitle";
import { GunGameTitle } from "./GunGameTitle";
import css from "./GameScreen.module.scss";
import { backdropOf, markShown, wasShown } from "./mapArt";

const labels: Record<Stage, string> = { engine: "Engine", files: "Game files", map: "Map", connect: "Connect" };

const tips = [
  "Game files stay on this device, so the next join starts in seconds.",
  "Press Esc during the match to pause or leave.",
];

type Props = {
  server: GameServerInfo;
  /** Until Play, show only the backdrop behind the setup window. */
  status: JoinStatus | null;
  name: string;
  /** The map loading; null while a map change hasn't said which map is next. */
  map: string | null;
  /** Joining: Cancel goes back to `href`. A map change mid-match: Leave server, as in the Esc menu. */
  leave: { kind: "cancel"; href: string } | { kind: "leave"; onLeave: () => void };
  /** Where the page serves map pictures from (@frag16/protocol/maps); without it, the plain field. */
  pictures?: string;
};

/**
 * The map's picture behind the name, under a scrim that keeps the name and the strip readable. It fades in once it
 * has loaded (at once if this page has shown it already); for a map without one, or if it fails, the survey grid.
 */
function MapArt({ map, pictures }: { map: string; pictures?: string }) {
  const picture = backdropOf(map, pictures);
  const [state, setState] = useState<"loading" | "shown" | "failed">(() =>
    picture && wasShown(picture.src) ? "shown" : "loading",
  );
  if (!picture || state === "failed") return <div className={css.survey} />;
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

/** What kind of map it is, under its name where it has no picture (the stylesheet shows it only over the grid). */
function MapKind({ map }: { map: string }) {
  const label = mapKindLabel(map);
  return label ? <small className={css.kind}>{label}</small> : null;
}

/** The plain map backdrop behind the end window. */
export function MapBackdrop({ map, pictures }: { map: string; pictures?: string }) {
  return (
    <div className={css.loading} aria-hidden="true">
      <MapArt map={map} pictures={pictures} />
      <div className={css.bigmap}>
        <b>{map}</b>
        <MapKind map={map} />
      </div>
    </div>
  );
}

export function LoadingView({ server, status, name, map, leave, pictures }: Props) {
  const art = loadingArt(server.mode, pictures);
  const changing = leave.kind === "leave";
  const tip = changing ? "Changing map" : tips[(map ?? server.map).length % tips.length];
  const label = changing ? `Changing map on ${server.name}` : `Joining ${server.name}`;
  return (
    <div
      className={art ? `${css.loading} ${css.illustrated}` : css.loading}
      data-mode={art?.mode}
      style={
        art
          ? ({
              "--scene": `url("${art.image}")`,
              "--crest": art.frame ? `url("${art.frame}")` : undefined,
            } as CSSProperties)
          : undefined
      }
      {...(status ? { role: "status", "aria-live": "polite", "aria-label": label } : { "aria-hidden": true })}
    >
      {art ? (
        <>
          <div className={css.scene} />
          {art.mode === "gungame" ? (
            <div className={css.switchback}>
              <GunGameTitle>Race to the knife</GunGameTitle>
            </div>
          ) : art.mode === "csdm" ? (
            <div className={css.deadHeat}>
              <CsdmTitle />
            </div>
          ) : (
            <div className={css.crest} role="img" aria-label={art.name} />
          )}
          {status && (
            <div className={css.destination}>
              {art.mode !== "csdm" && map && backdropOf(map, pictures) && (
                <div className={css.tile}>
                  <MapArt key={map} map={map} pictures={pictures} />
                </div>
              )}
              <div className={css.description}>
                <strong>{changing ? "Changing map" : "Joining server"}</strong>
                <b>{map || server.name}</b>
                <span>
                  {[
                    map && server.name,
                    server.region,
                    server.slots ? `${server.players} of ${server.slots} players` : null,
                  ]
                    .filter(Boolean)
                    .join("  /  ")}
                </span>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          {map && <MapArt key={map} map={map} pictures={pictures} />}
          <div className={css.bigmap}>
            {/* Until a map change says which map is next, an empty line keeps the place of its name. */}
            <b>{map ?? "\u00a0"}</b>
            {map && <MapKind map={map} />}
            {status && <span>{tip}</span>}
          </div>
        </>
      )}
      {status && <LoadingStrip server={server} status={status} name={name} leave={leave} illustrated={!!art} />}
    </div>
  );
}

type StripProps = Pick<Props, "server" | "name" | "leave"> & { status: JoinStatus; illustrated: boolean };

function LoadingStrip({ server, status, name, leave, illustrated }: StripProps) {
  const changing = leave.kind === "leave";
  const current = status.stage === "playing" ? "connect" : status.stage;
  const detail =
    status.toDownload > 0 && status.downloaded < status.toDownload
      ? `${status.detail}: ${megabytes(status.downloaded)} of ${megabytes(status.toDownload)} MB`
      : status.detail;
  return (
    <div className={css.strip}>
      {!illustrated && (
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
      )}
      <div className={css.progress}>
        {illustrated && (
          <div className={css.transfer}>
            <span>{detail}</span>
            <b>{progressPercent(status.progress)}%</b>
          </div>
        )}
        <div className={css.segs} style={{ gridTemplateColumns: stages.map((s) => `${stageWeights[s]}fr`).join(" ") }}>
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
        {!illustrated && <div className={css.detail}>{detail}</div>}
      </div>
      <div className={css.who}>
        <small>{changing ? "Playing as" : illustrated ? "Joining as" : "You join as"}</small>
        <b>{name}</b>
        {leave.kind === "leave" ? (
          <button type="button" className="btn" onClick={leave.onLeave}>
            Leave server
          </button>
        ) : (
          <Link className="btn" href={leave.href}>
            Cancel
          </Link>
        )}
      </div>
    </div>
  );
}
