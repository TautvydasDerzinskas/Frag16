"use client";

import { type CSSProperties, useEffect, useRef } from "react";
import { loadingArt } from "@/lib/game/loadingArt";
import { type GunGame, levelCard } from "@/lib/game/match/gungame";
import { raceRows } from "@/lib/game/match/gungameScores";
import { pingText, type scoreRows } from "@/lib/game/match/scoreboard";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { GunGameTitle } from "../GunGameTitle";
import { PlayerName, ScoreboardFooter } from "./ScoreboardPlayers";
import css from "./GunGameBoard.module.scss";

const position = (place: number | null) => (place === null ? "–" : String(place).padStart(2, "0"));

type Props = {
  store: MatchStore;
  game: GunGame;
  rows: ReturnType<typeof scoreRows>;
  serverName: string;
  map: string;
  pictures?: string;
};

/** Grid (design/gungame.html A). One race across both sides, including players waiting to respawn. */
export function GunGameBoard({ store, game, rows, serverName, map, pictures }: Props) {
  const roster = useMatch(store, (s) => s.gunGameRoster);
  const racers = raceRows([...rows.T, ...rows.CT], roster, game);
  const me = racers.find((r) => r.row.me);
  const card = me && levelCard(game);
  const leader = racers.find((r) => r.place === 1);
  const art = loadingArt("gungame", pictures);
  const list = useRef<HTMLDivElement>(null);

  // With pointer lock the canvas receives the wheel even over a long list.
  useEffect(() => {
    const scroll = (e: WheelEvent) => {
      const el = list.current;
      if (!el || !document.pointerLockElement || el.scrollHeight <= el.clientHeight || !e.deltaY || e.ctrlKey) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      el.scrollTop += e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1);
    };
    const page = (e: KeyboardEvent) => {
      const el = list.current;
      if (!el || el.scrollHeight <= el.clientHeight || (e.code !== "PageDown" && e.code !== "PageUp")) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      el.scrollTop += el.clientHeight * (e.code === "PageDown" ? 0.85 : -0.85);
    };
    window.addEventListener("wheel", scroll, { capture: true, passive: false });
    window.addEventListener("keydown", page, true);
    return () => {
      window.removeEventListener("wheel", scroll, true);
      window.removeEventListener("keydown", page, true);
    };
  }, []);

  return (
    <section className={css.grid} aria-label={`GunGame scoreboard · ${serverName}`} data-dense={racers.length > 10}>
      <div className={css.banner} style={art ? ({ "--scene": `url("${art.image}")` } as CSSProperties) : undefined}>
        <GunGameTitle>
          {map} / {racers.length} players
        </GunGameTitle>
        {leader && (
          <div className={css.leader}>
            <small>Race leader</small>
            <div>
              <bdi>{leader.row.name}</bdi>{" "}
              <strong>
                {leader.level} / {game.levels}
              </strong>
            </div>
          </div>
        )}
      </div>
      {me && card && (
        <div className={css.recap}>
          {me.place && <strong>{position(me.place)}</strong>}
          <bdi>You · {me.row.name}</bdi>
          <b>Level {card.level}</b>
          {card.weapon?.name}
          {card.next && <span>› &nbsp; {card.next.name} next</span>}
        </div>
      )}
      <div className={css.scroll} ref={list} role="region" aria-label="GunGame standings">
        <table aria-label="Players by race position">
          <thead>
            <tr>
              <th aria-label="Place">#</th>
              <th>Player</th>
              <th>Level</th>
              <th className={css.gun}>Current</th>
              <th aria-label="Kills">K</th>
              <th aria-label="Deaths">D</th>
              <th>Ping</th>
            </tr>
          </thead>
          <tbody>
            {racers.map(({ row, level, weapon, place }) => (
              <tr key={row.index} data-me={row.me} data-first={place === 1} data-dead={row.dead}>
                <td>{position(place)}</td>
                <td>
                  <PlayerName row={row} showBomb={false} badge={row.me ? "You" : undefined} />
                </td>
                <td>
                  <div className={css.level}>
                    <b>{level || "–"}</b>
                    <i
                      aria-hidden="true"
                      style={
                        {
                          "--levels": game.levels,
                          "--progress": Math.min(1, level / game.levels) * 100 + "%",
                        } as CSSProperties
                      }
                    />
                  </div>
                </td>
                <td className={css.gun}>{weapon ?? "–"}</td>
                <td>{row.frags}</td>
                <td>{row.deaths}</td>
                <td>{pingText(row)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ScoreboardFooter spectators={rows.spectators} />
    </section>
  );
}
