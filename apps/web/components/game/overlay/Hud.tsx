"use client";

// The HUD, style C (broadcast): health and armour bottom left, the bomb and buy-zone flags above them, War3FT's
// panel (its race's face, and its ultimate and race key beside ours: War3Hud), the server's status line (target ID, a plugin's text) and the chat above those, scores and the round clock in a strip
// at the top, with a planted bomb's fuse burning along the top edge, money and ammunition bottom right.
// Each part re-renders only when its own numbers change.
// The clock ticks once a second on its own. The kill feed is ours on every server (KillFeed), and so are the game's
// centre notices, beside what each is about (Notices), and the game's planting and defusing bar, as the bomb's keypad
// under the crosshair (Keypad). On Zombie Plague servers the strip, health and money give way to ZombieHud's parts; on
// GunGame and CSDM servers the strip and money to ModeHud's.
import { mapPicture } from "@frag16/protocol/maps";
import type { RadarPicture } from "@frag16/protocol/radar";
import { Fragment, useEffect, useState } from "react";
import type { FrameCounter } from "@/lib/game/engine/frames";
import type { PlayerSource } from "@/lib/game/engine/players";
import type { ViewSource } from "@/lib/game/engine/view";
import type { Pictures } from "@/lib/game/model/pictures";
import { aliveCount, pips, type Side } from "@/lib/game/match/alive";
import { playing, XP_SHOW_MS, type MatchState, type XpGain } from "@/lib/game/match/state";
import { formatStatus } from "@/lib/game/match/statusBar";
import { RACES, type War3Status, xpNote, xpScenes } from "@/lib/game/match/war3";
import type { MatchStore } from "@/lib/game/match/store";
import { MAP_TILE_MS } from "@/lib/game/match/rotation";
import { useMatch } from "@/lib/game/match/useMatch";
import { VOTE_KICK_COMMAND, voteKickButton } from "@/lib/game/match/voteKick";
import { watching } from "@/lib/game/match/watching";
import { BombIcon, CartIcon, DefuserIcon, KickIcon, ShieldIcon } from "./icons";
import { ItemIcon } from "./war3Icons";
import { ActionSlots, alertContent, RaceFace, XpCut } from "./War3Hud";
import { AnnounceFlash, Announcer } from "./Announcer";
import { Chat, type ChatBoxProps } from "./Chat";
import { Clock } from "./Clock";
import { FpsNote, FpsTag, type FpsToggle } from "./FpsCounter";
import { FuseEdge } from "./FuseEdge";
import { Keypad } from "./Keypad";
import { Vitals, Ammunition } from "./Vitals";
import { Inventory } from "./Inventory";
import { Radar } from "./Radar";
import { RadarTv, type TvSetup, useRadarTv } from "./RadarTv";
import { RoundEnd } from "./RoundEnd";
import { useCountUp } from "./useCountUp";
import { useShowing } from "./useShowing";
import { KillFeed } from "./KillFeed";
import { Notice, useNotice } from "./Notices";
import { AmmoPacks, WatchedZombieVitals, ZombieBanner, ZombieMeter, ZombieVignette, ZombieVitals } from "./ZombieHud";
import { BackIn, CsdmStrip, GunGamePop, GunGameStrip, LevelCard, ProtectedTag } from "./ModeHud";
import { slideAnnouncements } from "./slideAnnouncements";
import { teamClass } from "./teams";
import css from "./Overlay.module.scss";

const money = (n: number) => `$${n.toLocaleString("en-US")}`;

/**
 * A team's players beside its score (design/hud-scale-alive.html, look B): a pip each, lit while alive and an outline
 * once dead, the living nearest the clock, and the count with them on a big team.
 */
function TeamPips({ team, side }: { team: "T" | "CT"; side: Side }) {
  if (side.players === 0) return null;
  const { lit, out, count, thin } = pips(side);
  const row = [
    ...Array.from({ length: lit }, (_, i) => <i key={`lit${i}`} className={css.alivePip} />),
    ...Array.from({ length: out }, (_, i) => <i key={`out${i}`} className={`${css.alivePip} ${css.alivePipOut}`} />),
  ];
  const number = count !== null && (
    <b key="count" className={css.aliveCount}>
      {count}
    </b>
  );
  return (
    <span className={`${css.alivePips} ${teamClass(team)} ${thin ? css.alivePipsThin : ""}`} aria-hidden="true">
      {team === "T" ? [number, ...row.toReversed()] : [...row, number]}
    </span>
  );
}

const alive = (side: Side) => (side.players > 0 ? `, ${side.alive} of ${side.players} alive` : "");

/** The score strip: each team's score and players alive either side of the round clock. */
function Strip({ store, players }: { store: MatchStore; players: PlayerSource | undefined }) {
  const teams = useMatch(store, (s) => s.teams);
  const roster = useMatch(store, (s) => s.players);
  // Only players still in the game's own list, as the scoreboard has them.
  const { T, CT } = aliveCount(roster, null, players?.read());
  return (
    <div
      className={css.strip}
      aria-label={`Terrorists ${teams.T}${alive(T)}; Counter-Terrorists ${teams.CT}${alive(CT)}`}
    >
      <TeamPips team="T" side={T} />
      <span className={css.t}>{teams.T}</span>
      <Clock store={store} />
      <span className={css.ct}>{teams.CT}</span>
      <TeamPips team="CT" side={CT} />
    </div>
  );
}

function Flags({ store }: { store: MatchStore }) {
  const bomb = useMatch(store, (s) => s.hud.bomb);
  const buyZone = useMatch(store, (s) => s.hud.buyZone);
  const buyClosed = useMatch(store, (s) => s.hud.buyClosed);
  const defuser = useMatch(store, (s) => s.hud.defuser);
  return (
    <div className={css.flags}>
      {buyZone && (
        <span className={`${css.flag} ${css.buyFlag} ${buyClosed ? css.buyClosed : ""}`}>
          <CartIcon />
          {buyClosed ? <s aria-label="Buy time is over">BUY</s> : "BUY"}
        </span>
      )}
      {defuser && (
        <span className={`${css.flag} ${css.defuseFlag}`}>
          <DefuserIcon />
          KIT
        </span>
      )}
      {(bomb === "carrying" || bomb === "in-zone") && (
        <span className={`${css.flag} ${bomb === "in-zone" ? css.bombZone : css.bomb}`}>
          <BombIcon />
          {bomb === "in-zone" ? "PLANT HERE" : "BOMB"}
        </span>
      )}
    </div>
  );
}

/** The server's status line: CS's target ID, or a plugin's text such as War3FT's race and XP. */
function StatusLine({ store, players }: { store: MatchStore; players: PlayerSource | undefined }) {
  const status = useMatch(store, (s) => s.status);
  const roster = useMatch(store, (s) => s.players);
  let info: ReturnType<PlayerSource["read"]> | undefined;
  const nameOf = (index: number) => (info ??= players?.read() ?? []).find((p) => p.index === index)?.name;
  const lines = Object.keys(status.lines)
    .map(Number)
    .sort((a, b) => a - b)
    .map((n) => formatStatus(status.lines[n] ?? "", status.values, nameOf))
    .filter((segments) => segments.length > 0);
  if (lines.length === 0) return null;
  return (
    <div className={css.status}>
      {lines.map((segments, n) => (
        <p key={n}>
          {segments.map((s, i) => (
            <span key={i} className={s.player === undefined ? undefined : teamClass(roster[s.player]?.team)}>
              {s.text}
            </span>
          ))}
        </p>
      ))}
    </div>
  );
}

const RING = 27;
const count = (n: number) => n.toLocaleString("en-US");

/**
 * War3FT, option D (design/war3-hud.html): the race's face (design/war3-shop-races.html, option 1C) in a ring that
 * fills with XP towards the next level, the level on it, and the race, XP and items beside it. Ours while alive, with
 * the ultimate's and the race key's slots (ActionSlots); the watched player's when dead.
 * XP just gained or lost shows in the ring (design/hud-feed-notices.html, option C, with the radar's TV): a glow round
 * it, the count running up, the ring filling, and a TV cut-in over the face with the sum and why (XpCut), so nothing
 * beside the ring moves. A level gained glows gold and pops the level badge.
 */
function War3Panel({
  war3,
  ultimate,
  portraits,
  gain = null,
  alert = null,
}: {
  war3: War3Status | null;
  /** Our own panel: War3FT says the ultimate is ready (true) or not (false). Null for the player watched. */
  ultimate: boolean | null;
  /** The page's pictures folder, where the race portraits are. */
  portraits: string | undefined;
  gain?: XpGain | null;
  alert?: MatchState["war3Alert"];
}) {
  const shownXp = useCountUp(war3?.xp ?? 0);
  if (!war3) return null;
  const race = RACES[war3.race] ?? RACES[0]!;
  const progress = war3.next === null ? 1 : war3.next > 0 ? Math.min(1, shownXp / war3.next) : 0;
  const xp =
    war3.race === 0
      ? "Choose a race"
      : war3.next === null
        ? `${count(shownXp)} XP · top level`
        : `${count(shownXp)} / ${count(war3.next)} XP`;
  const note = gain && war3.race > 0 ? xpNote(gain, war3.level) : null;
  const scenes = gain && war3.race > 0 ? xpScenes(gain, war3.level) : null;
  const level = note?.tone === "level";
  const event = alert && war3.race > 0 ? alertContent(alert.alert, war3.race, level ? war3.level : null) : null;
  return (
    <div className={`${css.war3} ${css[`race${war3.race}`] ?? ""}`}>
      <span className={css.ring}>
        {note && (
          <span key={gain!.id} className={`${css.war3Glow} ${level ? css.war3GlowLevel : ""}`} aria-hidden="true" />
        )}
        <svg className={css.ringTrack} viewBox="0 0 62 62" aria-hidden="true" focusable="false">
          <circle className={css.ringBase} cx="31" cy="31" r={RING} />
          {/* A new level starts the ring afresh rather than winding it back. */}
          {progress > 0 && (
            <circle
              key={war3.level}
              className={css.ringFill}
              cx="31"
              cy="31"
              r={RING}
              pathLength={1}
              strokeDasharray={`${progress} 1`}
            />
          )}
        </svg>
        <span className={css.emblem}>
          <RaceFace race={war3.race} portraits={portraits} />
          {event ? (
            <Fragment key={alert!.at}>{event.cut}</Fragment>
          ) : (
            scenes && <XpCut key={gain!.id} scenes={scenes} />
          )}
        </span>
        {war3.race > 0 && (
          <span
            key={level ? gain!.id : "level"}
            className={`${css.levelBadge} ${level ? css.levelUp : ""}`}
            aria-label={`Level ${war3.level}`}
          >
            {war3.level}
          </span>
        )}
      </span>
      <span className={css.war3Info}>
        {event ? (
          <span key={alert!.at} className={css.war3Alert} role="status">
            <b>{event.title}</b>
            <span>{event.detail}</span>
          </span>
        ) : (
          <>
            <b className={css.raceName}>{race.name}</b>
            <span className={css.xpText}>{xp}</span>
          </>
        )}
        {note && (
          <span key={gain!.id} className={css.srOnly} role="status">
            {note.parts.join(", ")}
          </span>
        )}
        {war3.items.length > 0 && (
          <span className={css.war3Items}>
            {war3.items.map((item) => (
              <span key={item.key} className={css.war3Item} title={item.name}>
                <ItemIcon item={item.key} />
                {item.short}
                {item.charges !== undefined && <small> ×{item.charges}</small>}
              </span>
            ))}
          </span>
        )}
      </span>
      {ultimate !== null && <ActionSlots race={war3.race} level={war3.level} ready={ultimate} />}
    </div>
  );
}

/** Our panel, with the XP War3FT just gave or took for a few seconds (XP_SHOW_MS). */
function MyWar3({ store, portraits }: { store: MatchStore; portraits: string | undefined }) {
  const war3 = useMatch(store, (s) => s.war3);
  const ultimate = useMatch(store, (s) => s.hud.ultimate);
  const gain = useMatch(store, (s) => s.xpGain);
  const alert = useMatch(store, (s) => s.war3Alert);
  const active = useShowing(alert?.at ?? null, XP_SHOW_MS);
  const showing = useShowing(gain?.at ?? null, XP_SHOW_MS);
  return (
    <War3Panel
      war3={war3}
      ultimate={ultimate}
      portraits={portraits}
      gain={showing ? gain : null}
      alert={active ? alert : null}
    />
  );
}

/** The player watched, from War3FT's note on them; their ultimate isn't in it, and their keys aren't ours. */
function WatchedWar3({ store, portraits }: { store: MatchStore; portraits: string | undefined }) {
  const war3 = useMatch(store, (s) => (s.spectator.target ? (s.spectator.war3[s.spectator.target] ?? null) : null));
  return <War3Panel war3={war3} ultimate={null} portraits={portraits} />;
}

/**
 * Frag16 Server's vote kick, just above the spectator bar (lib/game/match/voteKick.ts): pressed, or K, while the server
 * allows it; otherwise it says why not, with a wait counting down.
 */
function VoteKick({ store, command }: { store: MatchStore; command: (text: string) => void }) {
  const voteKick = useMatch(store, (s) => s.voteKick);
  const [now, setNow] = useState(() => Date.now());
  const waiting = voteKick?.state === "wait";
  useEffect(() => {
    if (!waiting) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [waiting]);
  // A wait that came after the last tick counts from when it came.
  const button = voteKickButton(voteKick, Math.max(now, voteKick?.at ?? 0));
  if (!button) return null;
  return (
    <button
      type="button"
      className={`${css.voteKick} ${button.ready ? css.voteKickReady : ""}`}
      disabled={!button.ready}
      onClick={() => command(VOTE_KICK_COMMAND)}
      aria-keyshortcuts="K"
      title={button.ready ? "Ask your team to vote a teammate off (K)" : `Vote kick: ${button.reason}`}
    >
      <KickIcon />
      Vote kick{button.ready ? <kbd>K</kbd> : <small>{button.reason}</small>}
    </button>
  );
}

/** An admin's way into the command bar while dead or watching, with the key that opens it anywhere. */
function AdminKey({ store, onAdmin }: { store: MatchStore; onAdmin: (() => void) | undefined }) {
  const admin = useMatch(store, (s) => s.admin !== null && s.admin.role !== "none");
  if (!admin || !onAdmin) return null;
  return (
    <button type="button" className={css.adminKey} onClick={onAdmin} aria-keyshortcuts="F2" title="Admin menu (F2)">
      <ShieldIcon />
      <kbd>F2</kbd>admin
    </button>
  );
}

type WatchProps = {
  store: MatchStore;
  me: number | null;
  players: PlayerSource | undefined;
  command: (text: string) => void;
  onAdmin: (() => void) | undefined;
};

/** The watched player's name, health and C4, where the game's spectator bars were. */
function WatchLabel({ store, me, players, command, onAdmin }: WatchProps) {
  const spectator = useMatch(store, (s) => s.spectator);
  const roster = useMatch(store, (s) => s.players);
  const bomb = useMatch(store, (s) => s.hud.bomb);
  const zombieWatched = useMatch(store, (s) => s.zombie?.watched);
  const label = watching(
    { spectator, players: roster, hud: { bomb }, zombie: zombieWatched && { watched: zombieWatched } },
    me,
    (index) => players?.read().find((p) => p.index === index)?.name,
  );
  if (!label) return null;
  return (
    <div className={css.watching}>
      <span className={css.watchLabel} role="status">
        {label.kind === "player" ? (
          <>
            <small>Watching</small>
            <span className={`${css.watchName} ${teamClass(label.team) ?? ""}`}>{label.name}</span>
            {label.bomb && (
              <span className={`${css.watchBomb} ${label.bomb === "in-zone" ? css.bombZone : css.bomb}`}>
                <BombIcon />
                C4
              </span>
            )}
            {label.health !== null && (
              <span className={css.watchHealth}>{label.health.toLocaleString("en-US")} HP</span>
            )}
          </>
        ) : (
          <small>Free camera</small>
        )}
        <BackIn store={store} />
      </span>
      <span className={css.watchKeys}>
        <span>
          <kbd>Click</kbd>next
        </span>
        <span>
          <kbd>Space</kbd>camera
        </span>
        <AdminKey store={store} onAdmin={onAdmin} />
      </span>
      <VoteKick store={store} command={command} />
    </div>
  );
}

/** Our money; it flashes red and shakes when the game says we can't afford something (notices.ts). */
function Wallet({ store }: { store: MatchStore }) {
  const cash = useMatch(store, (s) => s.hud.money);
  const notice = useNotice(store);
  const broke = notice?.notice.broke ? notice.id : null;
  // Keyed by the notice, so each try at buying shakes it afresh.
  return (
    <div key={broke ?? "money"} className={`${css.wallet} ${css.money} ${broke ? css.broke : ""}`}>
      {money(cash)}
    </div>
  );
}

/**
 * The radar while alive, or between rounds the radar's TV in its place, for the dead too (RadarTv). Its own part, so
 * the TV's scenes redraw it alone.
 */
function RadarCorner({
  store,
  me,
  alive,
  view,
  picture,
  tv,
}: {
  store: MatchStore;
  me: number | null;
  alive: boolean;
  view: ViewSource;
  picture: RadarPicture | undefined;
  tv: TvSetup | undefined;
}) {
  const show = useRadarTv(store, me, tv);
  if (show && tv) return <RadarTv show={show} setup={tv} />;
  return alive ? <Radar store={store} me={me} view={view} picture={picture} map={tv?.map} /> : null;
}

/** The next map under the clock (design/last-round.html, A), then one line until the change. */
function NextMap({ store, base }: { store: MatchStore; base?: string }) {
  const notice = useMatch(store, (s) => s.rotation);
  const expanded = useShowing(notice?.at ?? null, MAP_TILE_MS);
  if (!notice) return null;
  const picture = expanded && base !== undefined && mapPicture(notice.map, "thumb", base);
  return (
    <div className={css.nextMap} data-expanded={expanded} role="status">
      {picture && <span style={{ backgroundImage: `url("${picture.src}")` }} />}
      <div>
        <strong>{notice.lastRound ? "Last round" : "Changing soon"}</strong>
        {expanded ? "Next map" : "Next"} <b>{notice.map}</b>
      </div>
    </div>
  );
}

type HudProps = {
  customAmmo?: boolean;
  store: MatchStore;
  me: number | null;
  players: PlayerSource | undefined;
  pictures?: Pictures;
  /** The page's pictures folder (the map pictures'), where War3FT's race portraits are; without it, race emblems. */
  portraits?: string;
  /** Runs a console command, for the HUD's own buttons. */
  command: (text: string) => void;
  /** Opens the admin command bar, for an admin's key in the spectator bar. */
  onAdmin?: () => void;
  /** The camera our radar turns with; without it the game's own radar shows. */
  view?: ViewSource;
  /** The map seen from above, under the radar's marks. */
  radar?: RadarPicture;
  /** The server and map, and the player's roulette setting, for the radar's TV between rounds; without them, no TV. */
  tv?: TvSetup;
  /** The engine's frames, counted for the FPS counter. */
  frames?: FrameCounter;
  /** The FPS counter is on (Shift+F or F8). */
  fps?: boolean;
  /** The last press of the counter's key, for its note. */
  fpsToggle?: FpsToggle | null;
  /** The chat box, while open (Y, U). */
  chatBox?: ChatBoxProps | null;
};

/** Health, money and the rest while we're alive on a team; for spectators and the dead, whom they watch. */
export function Hud({
  customAmmo = true,
  store,
  me,
  players,
  pictures,
  portraits,
  command,
  onAdmin,
  view,
  radar,
  tv,
  frames,
  fps,
  fpsToggle,
  chatBox,
}: HudProps) {
  const zombie = useMatch(store, (s) => s.zombie !== null);
  const gunGame = useMatch(store, (s) => s.gunGame !== null);
  const csdm = useMatch(store, (s) => s.csdm !== null);
  const alive = useMatch(store, (s) => playing(s, me));
  return (
    <div className={css.hud}>
      {zombie && <ZombieVignette store={store} />}
      {zombie ? (
        <ZombieMeter store={store} />
      ) : gunGame ? (
        <GunGameStrip store={store} me={me} players={players} />
      ) : csdm ? (
        <CsdmStrip store={store} />
      ) : (
        <Strip store={store} players={players} />
      )}
      <FuseEdge store={store} />
      <AnnounceFlash store={store} />
      {/* Under the clock (under Zombie Plague's taller meter): an announcement, then the round's end. */}
      <div ref={slideAnnouncements} className={`${css.band} ${zombie ? css.bandLow : ""}`}>
        <NextMap store={store} base={portraits} />
        <FpsNote toggle={fpsToggle ?? null} />
        {gunGame && <GunGamePop store={store} me={me} players={players} />}
        <Announcer store={store} players={players} />
        <RoundEnd store={store} players={players} />
      </div>
      {/* The radar while alive (its TV between rounds), and the FPS counter under it (in its place without one). */}
      <div className={css.topLeft}>
        {view && <RadarCorner store={store} me={me} alive={alive} view={view} picture={radar} tv={tv} />}
        {fps && frames && <FpsTag frames={frames} />}
      </div>
      {zombie && <ZombieBanner store={store} me={me} players={players} pictures={pictures} />}
      <KillFeed store={store} me={me} players={players} pictures={pictures} />
      <div className={css.corner}>
        <Chat store={store} box={chatBox ?? null} />
        <StatusLine store={store} players={players} />
        {alive ? (
          <>
            <MyWar3 store={store} portraits={portraits} />
            <Flags store={store} />
            {csdm && <ProtectedTag store={store} />}
            {zombie ? <ZombieVitals store={store} /> : <Vitals store={store} />}
          </>
        ) : (
          <>
            <WatchedWar3 store={store} portraits={portraits} />
            {zombie && <WatchedZombieVitals store={store} />}
          </>
        )}
      </div>
      {/* Money buys nothing on GunGame and CSDM: GunGame's level card takes its place. */}
      {alive &&
        (zombie ? (
          <AmmoPacks store={store} />
        ) : gunGame ? (
          <LevelCard store={store} pictures={pictures} />
        ) : csdm ? null : (
          <Wallet store={store} />
        ))}
      {alive && customAmmo && <Ammunition store={store} />}
      {alive && <Inventory store={store} />}
      <Keypad store={store} me={me} alive={alive} />
      <Notice store={store} />
      {!alive && <WatchLabel store={store} me={me} players={players} command={command} onAdmin={onAdmin} />}
    </div>
  );
}
