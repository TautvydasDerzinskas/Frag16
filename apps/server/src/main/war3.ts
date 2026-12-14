// War3FT's XP, as its tables in XP.h at the revision native/build.py pins have it: the XP each level needs, and the XP
// a kill earns against a victim of each level. Quick and saved XP (wc3_save_xp 0 and 1) each have their own tables.

export type XpTable = {
  /** The XP a player needs for each level, from level 0. */
  needs: readonly number[]
  /** The XP a kill earns against a victim of each level, from level 0. */
  gives: readonly number[]
}

export const quickXp: XpTable = {
  needs: [0, 150, 300, 600, 1000, 1500, 2100, 2800, 3400, 4500, 5500],
  gives: [10, 15, 25, 35, 40, 50, 60, 70, 80, 90, 95]
}

export const savedXp: XpTable = {
  needs: [0, 100, 200, 400, 800, 1600, 3200, 6400, 12800, 25600, 51200],
  gives: [6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32]
}

/**
 * The kills it takes to reach each level from level 1 up, for a player who kills players of their own level and earns
 * no other XP (headshots, objectives and won rounds add more).
 */
export function climb({ needs, gives }: XpTable): number[] {
  let xp = 0
  let kills = 0
  return needs.slice(1).map((need, level) => {
    const each = gives[level]
    if (!each || each < 0) throw Error(`War3FT gives no XP for a kill at level ${level}.`)
    const more = Math.max(0, Math.ceil((need - xp) / each))
    kills += more
    xp += more * each
    return kills
  })
}

/** The XP a kill earns, from a victim at level 0 to one at the top level: "10–95 XP a kill". */
export const killXp = ({ gives }: XpTable): string => `${gives[0]}–${gives.at(-1)} XP a kill`
