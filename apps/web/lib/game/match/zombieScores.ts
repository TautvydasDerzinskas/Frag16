import type { Row } from "./scoreboard";
import { ROLE_NAMES, type Zombie, type ZombieMode } from "./zombie";

const modes: Record<ZombieMode, string> = {
  infection: "Infection",
  multi: "Multiple infection",
  swarm: "Swarm",
  nemesis: "Nemesis",
  survivor: "Survivor",
  plague: "Plague",
  armageddon: "Armageddon",
  other: "Special round",
};
const badges = ["", ROLE_NAMES.first, ROLE_NAMES.nemesis, ROLE_NAMES.survivor];

/** Never carry a round's pick over to a dead player or a replacement in the opposite team. */
export function zombieBadge(z: Zombie, row: Pick<Row, "index" | "team" | "dead" | "me">): string | undefined {
  if (row.dead || !z.mode) return;
  const i = row.index - 1;
  if (z.special) {
    const code = ((z.special[i >> 3] ?? 0) >> (2 * (i % 8))) & 3;
    if ((code === 3 ? "CT" : "T") === row.team) return badges[code] || undefined;
    return;
  }
  // Old bridges only expose the picked player, our role and the person we spectate.
  const role = row.me ? z.role : z.watched.player === row.index ? z.watched.role : undefined;
  if (role === "first" || role === "nemesis" || role === "survivor") return ROLE_NAMES[role];
  if (row.index !== z.picked) return;
  if (row.team === "CT" && z.mode === "survivor") return ROLE_NAMES.survivor;
  if (row.team === "T" && z.mode === "nemesis") return ROLE_NAMES.nemesis;
  if (row.team === "T" && z.mode === "infection") return ROLE_NAMES.first;
}

export function zombieSummary(z: Zombie) {
  const total = z.zombies + z.humans;
  return {
    round: z.mode ? modes[z.mode] : z.countdown ? `Infection in ${z.countdown}s` : "Waiting for infection",
    percent: total > 0 ? (100 * z.zombies) / total : null,
    // Both CS teams spawn human. Once the round starts, ZP moves infected players onto T.
    beforeInfection: z.mode === null && z.zombies === 0 && z.humans > 0,
  };
}
