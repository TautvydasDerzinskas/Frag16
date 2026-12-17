"use client";

import type { CSSProperties } from "react";
import { loadingArt } from "@/lib/game/loadingArt";
import { csdmStandings, type CsdmStanding } from "@/lib/game/match/csdmScores";
import { pingText, type scoreRows } from "@/lib/game/match/scoreboard";
import { CsdmTitle } from "../CsdmTitle";
import { PlayerName, ScoreboardFooter } from "./ScoreboardPlayers";
import { useScoreboardScroll } from "./useScoreboardScroll";
import css from "./CsdmBoard.module.scss";

function Standings({ players, title }: { players: CsdmStanding[]; title: string }) {
  return (
    <table aria-label={title}>
      <thead>
        <tr>
          <th aria-label="Overall rank">#</th>
          <th>{title}</th>
          <th>Kills</th>
          <th aria-label="Deaths">D</th>
          <th>K/D</th>
          <th>Ping</th>
        </tr>
      </thead>
      <tbody>
        {players.map(({ row, rank, ratio }) => (
          <tr key={row.index} data-me={row.me}>
            <td>{String(rank).padStart(2, "0")}</td>
            <td>
              <PlayerName row={row} badge={row.me ? "You" : undefined} />
            </td>
            <td>{row.frags}</td>
            <td>{row.deaths}</td>
            <td>{ratio}</td>
            <td>{pingText(row)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type Props = {
  rows: ReturnType<typeof scoreRows>;
  freeForAll: boolean;
  kills: { T: number; CT: number };
  serverName: string;
  map: string;
  pictures?: string;
};

/** Dead Heat (design/csdm.html B). Team kills replace round wins. */
export function CsdmBoard({ rows, freeForAll, kills, serverName, map, pictures }: Props) {
  const { left, right, me, leader, second, count } = csdmStandings(rows, freeForAll);
  const rival = me ?? second;
  const art = loadingArt("csdm", pictures);
  const list = useScoreboardScroll();
  return (
    <section className={css.board} aria-label="CSDM scoreboard" data-dense={Math.max(left.length, right.length) > 10}>
      <div className={css.banner} style={art ? ({ "--scene": `url("${art.image}")` } as CSSProperties) : undefined}>
        <CsdmTitle compact />
      </div>
      <div className={css.summary}>
        <div>
          <span>
            {freeForAll ? (
              <>
                Leader · <bdi>{leader?.row.name ?? "–"}</bdi>
              </>
            ) : (
              "Terrorists"
            )}
          </span>
          <b>{freeForAll ? (leader?.row.frags ?? "–") : kills.T}</b>
        </div>
        <small>Kills</small>
        <div>
          <b>{freeForAll ? (rival?.row.frags ?? "–") : kills.CT}</b>
          <span>
            {freeForAll ? me ? `You · #${me.rank}` : <bdi>{rival?.row.name ?? "–"}</bdi> : "Counter-Terrorists"}
          </span>
        </div>
      </div>
      <div className={css.scroll} ref={list} role="region" aria-label="Deathmatch standings">
        <Standings players={left} title={freeForAll ? "Player" : "Terrorists"} />
        {(!freeForAll || right.length > 0) && (
          <Standings players={right} title={freeForAll ? "Player" : "Counter-Terrorists"} />
        )}
      </div>
      <div className={css.footer}>
        <div className={css.match}>
          <bdi>{serverName}</bdi> / <bdi>{map}</bdi> / {freeForAll ? "Free for all" : "Team deathmatch"} / {count}{" "}
          players
        </div>
        <ScoreboardFooter spectators={rows.spectators} />
      </div>
    </section>
  );
}
