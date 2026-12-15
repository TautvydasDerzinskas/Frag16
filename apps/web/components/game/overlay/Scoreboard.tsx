"use client";

// Scoreboard, style B (glass): a centred card with the big team score and the two teams side by side. Shown while
// Tab is held. Names and pings come from the game's player list, refreshed once a second while it is open.
import { useEffect, useState } from "react";
import type { PlayerInfo, PlayerSource } from "@/lib/game/engine/players";
import { pingText, type Row, scoreRows } from "@/lib/game/match/scoreboard";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { BombIcon, SkullIcon } from "./icons";
import css from "./Overlay.module.scss";

function TeamTable({ rows, team, showBomb }: { rows: Row[]; team: "T" | "CT"; showBomb: boolean }) {
  return (
    <table className={css.table} aria-label={team === "T" ? "Terrorists" : "Counter-Terrorists"}>
      <thead>
        <tr>
          <th className={css.mark} />
          <th>Name</th>
          <th className={css.num}>Score</th>
          <th className={css.num}>Deaths</th>
          <th className={css.num}>Ping</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.index} className={`${r.me ? css.me : ""} ${r.dead ? css.dead : ""}`}>
            <td className={css.mark}>
              {r.dead ? (
                <SkullIcon />
              ) : showBomb && r.bomb ? (
                <span className={css.bomb}>
                  <BombIcon />
                </span>
              ) : null}
            </td>
            <td className={team === "T" ? css.t : css.ct}>{r.name}</td>
            <td className={css.num}>{r.frags}</td>
            <td className={css.num}>{r.deaths}</td>
            <td className={css.num}>{pingText(r)}</td>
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
}: {
  store: MatchStore;
  players: PlayerSource | undefined;
  serverName: string;
  map: string;
}) {
  const teams = useMatch(store, (s) => s.teams);
  const state = useMatch(store, (s) => s.players);
  const [info, setInfo] = useState<PlayerInfo[]>(() => players?.read() ?? []);
  useEffect(() => {
    if (!players) return;
    const tick = setInterval(() => setInfo(players.read()), 1000);
    return () => clearInterval(tick);
  }, [players]);
  const rows = scoreRows(info, state);
  // Only the bomb carrier's own team may know who carries it.
  const myTeam = rows.T.some((r) => r.me) ? "T" : rows.CT.some((r) => r.me) ? "CT" : null;
  return (
    <section className={`${css.glass} ${css.centered} ${css.scoreboard}`} aria-label="Scoreboard">
      <div className={css.score}>
        <span className={css.t}>Terrorists</span>
        <b>
          <span className={css.t}>{teams.T}</span> <span style={{ opacity: 0.4 }}>:</span>{" "}
          <span className={css.ct}>{teams.CT}</span>
        </b>
        <span className={css.ct}>Counter-Terrorists</span>
      </div>
      <p className={css.sub}>
        {serverName} · {map} · {info.length} players
      </p>
      <div className={css.teams}>
        <TeamTable rows={rows.T} team="T" showBomb={myTeam === "T"} />
        <TeamTable rows={rows.CT} team="CT" showBomb={false} />
      </div>
      {rows.spectators.length > 0 && (
        <p className={css.spectators}>Spectating: {rows.spectators.map((r) => r.name).join(", ")}</p>
      )}
    </section>
  );
}
