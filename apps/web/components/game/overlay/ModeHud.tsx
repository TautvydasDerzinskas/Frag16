"use client";

// Frag16 Server's own game modes in the HUD (design/hud-game-modes.html, option B for each). GunGame: a level card
// where the money was, the leader in the strip, and a level gained or lost, a player reaching the knife and the
// winner under the clock. CSDM: the teams' kills in the strip, a "Protected" tag over health after a spawn, the wait
// to come back in the spectator bar, and the quick bar with the guns at each spawn. Neither strip has the round clock:
// the rounds never end, so it would stand at 0:00. CSDM's loadout screen is Loadout.tsx.
import { type CSSProperties, useEffect, useState } from "react";
import type { PlayerSource } from "@/lib/game/engine/players";
import type { Pictures } from "@/lib/game/model/pictures";
import { type Loadout, loadoutName, QUICK_MS, secondsBack, teamKills } from "@/lib/game/match/csdm";
import { levelCard, POP_MS, popText } from "@/lib/game/match/gungame";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { GuardIcon, StarIcon } from "./icons";
import { WeaponPicture } from "./KillFeed";
import { useShowing } from "./useShowing";
import { teamClass } from "./teams";
import css from "./Overlay.module.scss";
import mode from "./ModeHud.module.scss";

const nameIn = (players: PlayerSource | undefined) => (index: number) =>
  players?.read().find((p) => p.index === index)?.name;

/** GunGame's strip: the mode, and the leader with their level. */
export function GunGameStrip({
  store,
  me,
  players,
}: {
  store: MatchStore;
  me: number | null;
  players: PlayerSource | undefined;
}) {
  const leader = useMatch(store, (s) => s.gunGame?.leader ?? null);
  const level = useMatch(store, (s) => s.gunGame?.leaderLevel ?? 0);
  const team = useMatch(store, (s) => (leader === null ? undefined : s.players[leader]?.team));
  const name = leader === null ? null : leader === me ? "You" : (nameIn(players)(leader) ?? "?");
  return (
    <div
      className={css.strip}
      aria-label={name ? `GunGame; ${name} lead${leader === me ? "" : "s"} on level ${level}` : "GunGame"}
    >
      <span className={mode.modeName}>GunGame</span>
      {name && (
        <span className={`${mode.leader} ${teamClass(team) ?? ""}`}>
          <StarIcon />
          {name}
          <small>{level}</small>
        </span>
      )}
    </div>
  );
}

/** CSDM's strip: each team's kills either side of the mode. */
export function CsdmStrip({ store }: { store: MatchStore }) {
  const roster = useMatch(store, (s) => s.players);
  const freeForAll = useMatch(store, (s) => s.csdm?.freeForAll);
  if (freeForAll) {
    return (
      <div className={css.strip}>
        <span className={mode.modeName}>Free for all</span>
      </div>
    );
  }
  const { T, CT } = teamKills(roster);
  return (
    <div className={css.strip} aria-label={`Deathmatch: Terrorists ${T} kills, Counter-Terrorists ${CT} kills`}>
      <span className={css.t}>{T}</span>
      <span className={mode.modeName}>Deathmatch</span>
      <span className={css.ct}>{CT}</span>
    </div>
  );
}

/** GunGame's level card, where the money is on other servers. */
export function LevelCard({ store, pictures }: { store: MatchStore; pictures: Pictures | undefined }) {
  const gunGame = useMatch(store, (s) => s.gunGame);
  const card = levelCard(gunGame);
  if (!card) return null;
  return (
    <section
      key={card.level}
      className={mode.levelCard}
      aria-label={`Level ${card.level} of ${card.levels}${card.weapon ? `, ${card.weapon.name}` : ""}. ${card.goal}.`}
    >
      <div className={mode.levelTop}>
        <span className={mode.label}>Level</span>
        <span className={mode.levelNumber}>
          {card.level}
          <small> / {card.levels}</small>
        </span>
      </div>
      {card.weapon && (
        <div className={mode.levelGun}>
          <WeaponPicture weapon={card.weapon.feed} pictures={pictures} className={mode.levelPicture} named={false} />
          {card.weapon.name}
        </div>
      )}
      <div className={mode.levelGoal}>
        <span className={mode.pips} aria-hidden="true">
          {Array.from({ length: card.need }, (_, i) => (
            <i key={i} className={i < card.kills ? mode.pipOn : undefined} />
          ))}
        </span>
        {card.goal}
      </div>
      <div className={mode.levelBar} aria-hidden="true">
        <i style={{ "--progress": card.progress } as CSSProperties} />
      </div>
      {card.next && (
        <div className={mode.levelNext}>
          Next: <b>{card.next.name}</b>
        </div>
      )}
    </section>
  );
}

/** GunGame's moments under the clock: our level gained or stolen, a player on the knife, the winner. */
export function GunGamePop({
  store,
  me,
  players,
}: {
  store: MatchStore;
  me: number | null;
  players: PlayerSource | undefined;
}) {
  const gunGame = useMatch(store, (s) => s.gunGame);
  const pop = gunGame?.pop ?? null;
  const showing = useShowing(pop?.at ?? null, POP_MS);
  if (!showing || !pop) return null;
  const text = popText(gunGame, pop.at, me, nameIn(players));
  if (!text) return null;
  return (
    <div key={pop.id} className={`${mode.pop} ${mode[text.tone]}`} role="status">
      <b>{text.title}</b>
      {text.detail && <small>{text.detail}</small>}
    </div>
  );
}

/** Over health after a spawn, until the protection ends or we fire. */
export function ProtectedTag({ store }: { store: MatchStore }) {
  const shown = useMatch(store, (s) => s.csdm?.protected === true);
  if (!shown) return null;
  return (
    <span className={mode.protected} role="status">
      <GuardIcon />
      Protected
    </span>
  );
}

/** In the spectator bar while dead on CSDM: the seconds until we're back. */
export function BackIn({ store }: { store: MatchStore }) {
  const csdm = useMatch(store, (s) => s.csdm);
  const [now, setNow] = useState(() => Date.now());
  const waiting = csdm?.backAt != null;
  useEffect(() => {
    if (!waiting) return;
    setNow(Date.now());
    const tick = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(tick);
  }, [waiting, csdm?.backAt]);
  const seconds = secondsBack(csdm, now);
  if (seconds === null) return null;
  return (
    <span className={mode.backIn}>
      <small>Back in</small>
      {seconds}
    </span>
  );
}

/**
 * At each spawn on CSDM, low in the middle: the guns we came back with, a ring running out over QUICK_MS, Enter to put
 * it away and B to change them (Loadout.tsx).
 */
export function QuickBar({ guns, at }: { guns: Loadout | null; at: number }) {
  return (
    <section key={at} className={mode.quick} role="status" style={{ "--quick": `${QUICK_MS}ms` } as CSSProperties}>
      <span className={mode.quickRing} aria-hidden="true" />
      <span className={mode.quickWhat}>
        <small>{guns ? "Your guns" : "No guns chosen"}</small>
        <b>{guns ? loadoutName(guns) : "Your team's pistol"}</b>
      </span>
      <span className={mode.quickKey}>
        <kbd>Enter</kbd>OK
      </span>
      <span className={mode.quickKey}>
        <kbd>B</kbd>Change
      </span>
    </section>
  );
}
