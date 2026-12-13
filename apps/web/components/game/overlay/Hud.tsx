"use client";

// The HUD, style C (broadcast): health and armour bottom left, the bomb and buy-zone flags above them, War3FT's
// panel, the server's status line (target ID, a plugin's text) and the chat above those, scores and the round clock in a strip
// at the top, with a planted bomb's fuse burning along the top edge, money bottom right. Ammunition stays the game's
// own: the flag that hides it also turns off weapon switching. Each part re-renders only when its own numbers change;
// the clock ticks once a second on its own. On Zombie Plague servers the strip, health and money give way to
// ZombieHud's parts.
import { type ReactNode, useEffect, useState } from "react";
import type { PlayerSource } from "@/lib/game/engine/players";
import type { Pictures } from "@/lib/game/model/pictures";
import type { TeamName } from "@/lib/game/match/messages";
import { playing, XP_SHOW_MS } from "@/lib/game/match/state";
import { formatStatus } from "@/lib/game/match/statusBar";
import { RACES, type War3Status } from "@/lib/game/match/war3";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { VOTE_KICK_COMMAND, voteKickButton } from "@/lib/game/match/voteKick";
import { watching } from "@/lib/game/match/watching";
import { BombIcon, CartIcon, DefuserIcon, KickIcon, ShieldIcon } from "./icons";
import { BoltIcon, ItemIcon, LevelUpIcon, RaceEmblem, XpIcon } from "./war3Icons";
import { AnnounceFlash, Announcer } from "./Announcer";
import { Chat } from "./Chat";
import { Clock } from "./Clock";
import { FuseEdge } from "./FuseEdge";
import { RoundEnd } from "./RoundEnd";
import { useShowing } from "./useShowing";
import { AmmoPacks, ZombieBanner, ZombieFeed, ZombieMeter, ZombieVignette, ZombieVitals } from "./ZombieHud";
import css from "./Overlay.module.scss";

const money = (n: number) => `$${n.toLocaleString("en-US")}`;

function Strip({ store }: { store: MatchStore }) {
  const teams = useMatch(store, (s) => s.teams);
  return (
    <div className={css.strip} aria-label={`Terrorists ${teams.T}, Counter-Terrorists ${teams.CT}`}>
      <span className={css.t}>{teams.T}</span>
      <Clock store={store} />
      <span className={css.ct}>{teams.CT}</span>
    </div>
  );
}

function Vitals({ store }: { store: MatchStore }) {
  const health = useMatch(store, (s) => s.hud.health);
  const armor = useMatch(store, (s) => s.hud.armor);
  return (
    <div className={css.vitals}>
      <span className={`${css.big} ${health <= 25 ? css.low : ""}`}>{health}<small> HP</small></span>
      <span className={css.big} style={{ opacity: 0.85 }}>{armor}<small> AR</small></span>
    </div>
  );
}

function Flags({ store }: { store: MatchStore }) {
  const bomb = useMatch(store, (s) => s.hud.bomb);
  const buyZone = useMatch(store, (s) => s.hud.buyZone);
  const defuser = useMatch(store, (s) => s.hud.defuser);
  return (
    <div className={css.flags}>
      {buyZone && <span className={`${css.flag} ${css.buyFlag}`}><CartIcon />BUY</span>}
      {defuser && <span className={`${css.flag} ${css.defuseFlag}`}><DefuserIcon />KIT</span>}
      {(bomb === "carrying" || bomb === "in-zone") && (
        <span className={`${css.flag} ${bomb === "in-zone" ? css.bombZone : css.bomb} ${css.pulse}`}>
          <BombIcon />{bomb === "in-zone" ? "PLANT HERE" : "BOMB"}
        </span>
      )}
    </div>
  );
}

const teamClass = (team: TeamName | undefined) => (team === "T" ? css.t : team === "CT" ? css.ct : undefined);

/** The server's status line: CS's target ID, or a plugin's text such as War3FT's race and XP. */
function StatusLine({ store, players }: { store: MatchStore; players: PlayerSource | undefined }) {
  const status = useMatch(store, (s) => s.status);
  const roster = useMatch(store, (s) => s.players);
  let info: ReturnType<PlayerSource["read"]> | undefined;
  const nameOf = (index: number) => (info ??= players?.read() ?? []).find((p) => p.index === index)?.name;
  const lines = Object.keys(status.lines).map(Number).sort((a, b) => a - b)
    .map((n) => formatStatus(status.lines[n] ?? "", status.values, nameOf))
    .filter((segments) => segments.length > 0);
  if (lines.length === 0) return null;
  return (
    <div className={css.status}>
      {lines.map((segments, n) => (
        <p key={n}>
          {segments.map((s, i) => <span key={i} className={s.player === undefined ? undefined : teamClass(roster[s.player]?.team)}>{s.text}</span>)}
        </p>
      ))}
    </div>
  );
}

const RING = 27;
const count = (n: number) => n.toLocaleString("en-US");

/**
 * War3FT, option D (design/war3-hud.html): the race emblem in a ring that fills with XP towards the next level, the
 * level on it, and the race, XP, items and a ready ultimate beside it. Ours while alive; the watched player's when dead.
 */
function War3Panel({ war3, ultimate, children }: { war3: War3Status | null; ultimate: boolean; children?: ReactNode }) {
  if (!war3) return null;
  const race = RACES[war3.race] ?? RACES[0]!;
  const progress = war3.next === null ? 1 : war3.next > 0 ? Math.min(1, war3.xp / war3.next) : 0;
  const xp = war3.race === 0 ? "Choose a race" : war3.next === null ? `${count(war3.xp)} XP · top level` : `${count(war3.xp)} / ${count(war3.next)} XP`;
  return (
    <div className={`${css.war3} ${css[`race${war3.race}`] ?? ""}`}>
      <span className={css.ring}>
        <svg className={css.ringTrack} viewBox="0 0 62 62" aria-hidden="true" focusable="false">
          <circle className={css.ringBase} cx="31" cy="31" r={RING} />
          {progress > 0 && <circle className={css.ringFill} cx="31" cy="31" r={RING} pathLength={1} strokeDasharray={`${progress} 1`} />}
        </svg>
        <span className={css.emblem}><RaceEmblem race={war3.race} /></span>
        {war3.race > 0 && <span className={css.levelBadge} aria-label={`Level ${war3.level}`}>{war3.level}</span>}
      </span>
      <span className={css.war3Info}>
        <b className={css.raceName}>{race.name}</b>
        <span className={css.xpText}>{xp}</span>
        {(war3.items.length > 0 || ultimate) && (
          <span className={css.war3Items}>
            {war3.items.map((item) => (
              <span key={item.key} className={css.war3Item} title={item.name}>
                <ItemIcon item={item.key} />{item.short}{item.charges !== undefined && <small> ×{item.charges}</small>}
              </span>
            ))}
            {ultimate && <span className={`${css.ultimate} ${css.pulse}`}><BoltIcon />Ultimate ready</span>}
          </span>
        )}
      </span>
      {children}
    </div>
  );
}

/**
 * XP War3FT just gave or took, and a level gained, beside the panel for a few seconds (XP_SHOW_MS): the sum in the
 * race's colour with why. Each part shows afresh (its id is the key); a gain from before this life doesn't show.
 */
function XpPop({ store }: { store: MatchStore }) {
  const gain = useMatch(store, (s) => s.xpGain);
  if (!useShowing(gain?.at ?? null, XP_SHOW_MS) || !gain) return null;
  const lost = gain.xp < 0;
  const classes = [css.xpPop, lost && css.xpLost, gain.levelUp && css.xpLevel].filter(Boolean).join(" ");
  return (
    <span key={gain.id} className={classes} role="status">
      {gain.xp !== 0 && <b className={css.xpSum}><XpIcon />{lost ? "\u2212" : "+"}{count(Math.abs(gain.xp))} XP</b>}
      {gain.levelUp && <b className={css.xpLevelUp}><LevelUpIcon />Level up</b>}
      {gain.reasons.length > 0 && <span className={css.xpWhy}>{gain.reasons.join(" · ")}</span>}
    </span>
  );
}

function MyWar3({ store }: { store: MatchStore }) {
  const war3 = useMatch(store, (s) => s.war3);
  const ultimate = useMatch(store, (s) => s.hud.ultimate);
  return <War3Panel war3={war3} ultimate={ultimate}><XpPop store={store} /></War3Panel>;
}

/** The player watched, from War3FT's note on them; their ultimate isn't in it. */
function WatchedWar3({ store }: { store: MatchStore }) {
  const war3 = useMatch(store, (s) => (s.spectator.target ? (s.spectator.war3[s.spectator.target] ?? null) : null));
  return <War3Panel war3={war3} ultimate={false} />;
}

/**
 * Outpost's vote kick, just above the spectator bar (lib/game/match/voteKick.ts): pressed, or K, while the server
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
    <button type="button" className={`${css.voteKick} ${button.ready ? css.voteKickReady : ""}`} disabled={!button.ready}
      onClick={() => command(VOTE_KICK_COMMAND)} aria-keyshortcuts="K"
      title={button.ready ? "Ask your team to vote a teammate off (K)" : `Vote kick: ${button.reason}`}>
      <KickIcon />Vote kick{button.ready ? <kbd>K</kbd> : <small>{button.reason}</small>}
    </button>
  );
}

/** An admin's way into the command bar while dead or watching, with the key that opens it anywhere. */
function AdminKey({ store, onAdmin }: { store: MatchStore; onAdmin: (() => void) | undefined }) {
  const admin = useMatch(store, (s) => s.admin !== null && s.admin.role !== "none");
  if (!admin || !onAdmin) return null;
  return (
    <button type="button" className={css.adminKey} onClick={onAdmin} aria-keyshortcuts="F2" title="Admin menu (F2)">
      <ShieldIcon /><kbd>F2</kbd>admin
    </button>
  );
}

type WatchProps = { store: MatchStore; me: number | null; players: PlayerSource | undefined; command: (text: string) => void; onAdmin: (() => void) | undefined };

/** Whom a dead player or a spectator watches, and their health, where the game's spectator bars were. */
function WatchLabel({ store, me, players, command, onAdmin }: WatchProps) {
  const spectator = useMatch(store, (s) => s.spectator);
  const roster = useMatch(store, (s) => s.players);
  const label = watching({ spectator, players: roster }, me, (index) => players?.read().find((p) => p.index === index)?.name);
  if (!label) return null;
  return (
    <div className={css.watching}>
      <span className={css.watchLabel} role="status">
        {label.kind === "player"
          ? <><small>Watching</small><span className={teamClass(label.team)}>{label.name}</span>{label.health !== null && <span className={css.watchHealth}>{label.health} HP</span>}</>
          : <small>Free camera</small>}
      </span>
      <span className={css.watchKeys}><span><kbd>Click</kbd>next</span><span><kbd>Space</kbd>camera</span><AdminKey store={store} onAdmin={onAdmin} /></span>
      <VoteKick store={store} command={command} />
    </div>
  );
}

function Wallet({ store }: { store: MatchStore }) {
  const cash = useMatch(store, (s) => s.hud.money);
  return <div className={`${css.wallet} ${css.money}`}>{money(cash)}</div>;
}

type HudProps = {
  store: MatchStore;
  me: number | null;
  players: PlayerSource | undefined;
  pictures?: Pictures;
  /** Runs a console command, for the HUD's own buttons. */
  command: (text: string) => void;
  /** Opens the admin command bar, for an admin's key in the spectator bar. */
  onAdmin?: () => void;
};

/** Health, money and the rest while we're alive on a team; for spectators and the dead, whom they watch. */
export function Hud({ store, me, players, pictures, command, onAdmin }: HudProps) {
  const zombie = useMatch(store, (s) => s.zombie !== null);
  const alive = useMatch(store, (s) => playing(s, me));
  return (
    <div className={css.hud}>
      {zombie && <ZombieVignette store={store} />}
      {zombie ? <ZombieMeter store={store} /> : <Strip store={store} />}
      <FuseEdge store={store} />
      <AnnounceFlash store={store} />
      {/* Under the clock (under Zombie Plague's taller meter): an announcement, then the round's end. */}
      <div className={`${css.band} ${zombie ? css.bandLow : ""}`}>
        <Announcer store={store} players={players} />
        <RoundEnd store={store} players={players} />
      </div>
      {zombie && <><ZombieBanner store={store} me={me} players={players} pictures={pictures} /><ZombieFeed store={store} me={me} players={players} /></>}
      <div className={css.corner}>
        <Chat store={store} />
        <StatusLine store={store} players={players} />
        {alive ? <><MyWar3 store={store} /><Flags store={store} />{zombie ? <ZombieVitals store={store} /> : <Vitals store={store} />}</> : <WatchedWar3 store={store} />}
      </div>
      {alive && (zombie ? <AmmoPacks store={store} /> : <Wallet store={store} />)}
      {!alive && <WatchLabel store={store} me={me} players={players} command={command} onAdmin={onAdmin} />}
    </div>
  );
}
