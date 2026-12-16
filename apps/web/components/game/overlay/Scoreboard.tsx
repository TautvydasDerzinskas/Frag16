"use client";

// Scoreboard, style B (glass): a centred card with the big team score and the two teams side by side. Shown while
// Tab is held. Names and pings come from the game's player list, refreshed once a second while it is open.
import { type CSSProperties, useEffect, useState } from "react";
import { COUNTRIES } from "@/lib/game/country";
import type { PlayerInfo, PlayerSource } from "@/lib/game/engine/players";
import { pingText, type Row, scoreRows } from "@/lib/game/match/scoreboard";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { RACES } from "@/lib/game/match/war3";
import { WAR3_FRAME } from "@/lib/game/match/war3Art";
import { scoreboardHeroes, type Hero, type War3Roster } from "@/lib/game/match/war3Scores";
import { RaceFace } from "./War3Hud";
import { AdminShieldIcon, BombIcon, HiddenFlagIcon, RobotIcon, SkullIcon } from "./icons";
import css from "./Overlay.module.scss";
import flags from "./Flags.module.scss";

function PlayerName({ row, showBomb }: { row: Row; showBomb?: boolean }) {
  const country = row.country && COUNTRIES.get(row.country);
  return (
    <span className={css.identity}>
      {showBomb !== undefined && (
        <span className={css.mark}>
          {row.dead ? (
            <SkullIcon />
          ) : showBomb && row.bomb ? (
            <span className={css.bomb}>
              <BombIcon />
            </span>
          ) : null}
        </span>
      )}
      {row.bot ? (
        <span className={css.botIcon} role="img" aria-label="Bot">
          <RobotIcon />
        </span>
      ) : country ? (
        <span className={flags.flag} data-country={row.country} role="img" aria-label={country} title={country} />
      ) : (
        <span className={css.hiddenFlag} role="img" aria-label="No country flag" title="No country flag">
          <HiddenFlagIcon />
        </span>
      )}
      <bdi className={css.playerName}>{row.name}</bdi>
      {row.admin && (
        <span className={css.adminShield} role="img" aria-label="Admin">
          <AdminShieldIcon />
        </span>
      )}
    </span>
  );
}

function HeroName({
  row,
  showBomb,
  hero,
  portraits,
}: {
  row: Row;
  showBomb: boolean;
  hero: Hero | undefined;
  portraits?: string;
}) {
  const race = hero && RACES[hero.race];
  return (
    <div className={`${css.heroName} ${css[`race${hero?.race ?? 0}`] ?? ""}`}>
      <span className={css.heroPortrait} aria-hidden="true">
        {hero?.race ? <RaceFace key={hero.race} race={hero.race} portraits={portraits} /> : "–"}
      </span>
      <PlayerName row={row} showBomb={showBomb} />
      <span className={css.heroRace}>
        {race?.short ?? "–"}
        {hero && hero.race > 0 && <b>Lv {hero.level}</b>}
      </span>
    </div>
  );
}

function TeamTable({
  rows,
  team,
  showBomb,
  heroes,
  portraits,
}: {
  rows: Row[];
  team: "T" | "CT";
  showBomb: boolean;
  heroes: War3Roster | null;
  portraits?: string;
}) {
  return (
    <table className={css.table} aria-label={team === "T" ? "Terrorists" : "Counter-Terrorists"}>
      <thead>
        <tr>
          <th>Name</th>
          <th className={css.num}>Score</th>
          <th className={css.num}>Deaths</th>
          <th className={css.num}>Ping</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.index} className={`${r.me ? css.me : ""} ${r.dead ? css.dead : ""}`}>
            <td className={team === "T" ? css.t : css.ct}>
              {heroes ? (
                <HeroName row={r} showBomb={showBomb} hero={heroes[r.index]} portraits={portraits} />
              ) : (
                <PlayerName row={r} showBomb={showBomb} />
              )}
            </td>
            <td className={css.num}>
              <span className={css.statLabel}>S </span>
              {r.frags}
            </td>
            <td className={css.num}>
              <span className={css.statLabel}>D </span>
              {r.deaths}
            </td>
            <td className={css.num}>
              {pingText(r)}
              {pingText(r) !== "–" && <span className={css.statLabel}> ms</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Scoreboard({
  store,
  players,
  serverName,
  map,
  portraits,
}: {
  store: MatchStore;
  players: PlayerSource | undefined;
  serverName: string;
  map: string;
  portraits?: string;
}) {
  const teams = useMatch(store, (s) => s.teams);
  const state = useMatch(store, (s) => s.players);
  const badges = useMatch(store, (s) => s.adminBadges);
  const roster = useMatch(store, (s) => s.war3Roster);
  const own = useMatch(store, (s) => s.war3);
  const [info, setInfo] = useState<PlayerInfo[]>(() => players?.read({ flags: true }) ?? []);
  useEffect(() => {
    if (!players) return;
    const tick = setInterval(() => setInfo(players.read({ flags: true })), 1000);
    return () => clearInterval(tick);
  }, [players]);
  const rows = scoreRows(info, state, badges);
  const heroes = scoreboardHeroes(roster, own, info.find((p) => p.me)?.index);
  // Only the bomb carrier's own team may know who carries it.
  const myTeam = rows.T.some((r) => r.me) ? "T" : rows.CT.some((r) => r.me) ? "CT" : null;
  const board = (
    <>
      <div className={css.score}>
        <span className={css.t}>Terrorists</span>
        <b>
          <span className={css.t}>{teams.T}</span>{" "}
          {heroes ? <i className={css.scoreGem} aria-hidden="true" /> : <span style={{ opacity: 0.4 }}>:</span>}{" "}
          <span className={css.ct}>{teams.CT}</span>
        </b>
        <span className={css.ct}>Counter-Terrorists</span>
      </div>
      <p className={css.sub}>
        {serverName} · {map} · {info.length} players
      </p>
      <div className={css.teams}>
        <TeamTable rows={rows.T} team="T" showBomb={myTeam === "T"} heroes={heroes} portraits={portraits} />
        <TeamTable rows={rows.CT} team="CT" showBomb={false} heroes={heroes} portraits={portraits} />
      </div>
      <div className={css.spectators}>
        {rows.spectators.length > 0 && (
          <>
            Spectating{" "}
            {rows.spectators.map((row) => (
              <PlayerName key={row.index} row={row} />
            ))}
          </>
        )}
        <span className={css.legend}>
          <span className={css.adminShield}>
            <AdminShieldIcon /> Admin
          </span>
          <span className={css.botIcon}>
            <RobotIcon /> Bot
          </span>
        </span>
      </div>
    </>
  );
  if (!heroes) {
    return (
      <section className={`${css.glass} ${css.centered} ${css.scoreboard}`} aria-label="Scoreboard">
        {board}
      </section>
    );
  }
  const frame = portraits && `${portraits.replace(/\/$/, "")}/${WAR3_FRAME}`;
  return (
    <section
      className={`${css.scoreboard} ${css.frozen}`}
      aria-label="War3FT scoreboard"
      style={frame ? ({ "--ice-frame": `url("${frame}")` } as CSSProperties) : undefined}
    >
      <div className={css.frozenPanel}>{board}</div>
    </section>
  );
}
