// Players' team colours for names in the HUD's lines, looked up by name: plugins' text names players, not indexes.
import type { PlayerSource } from "@/lib/game/engine/players";
import type { TeamName } from "@/lib/game/match/messages";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import css from "./Overlay.module.scss";

export type TeamOf = (name: string) => TeamName | undefined;

export const teamClass = (team: TeamName | undefined) => (team === "T" ? css.t : team === "CT" ? css.ct : undefined);

/** A name's team, from the client's player list and the scoreboard's teams. */
export function useTeamOf(store: MatchStore, players: PlayerSource | undefined): TeamOf {
  const roster = useMatch(store, (s) => s.players);
  return (name) => {
    const player = players?.read().find((p) => p.name === name);
    return player ? roster[player.index]?.team : undefined;
  };
}
