// Counter-Strike 1.6's rules and bots: defaults, the values each one may take and when a change reaches a running server. Shared by
// the main process, which checks and applies them, and the renderer, which draws their controls.
import type { Bots, Rules } from './settings.ts'

/** When a change saved while the server runs takes effect. */
export type Applies = 'now' | 'next round' | 'next map' | 'new players' | 'new bots'

export const ruleApplies: Record<keyof Rules, Applies> = {
  friendlyFire: 'now',
  shield: 'now',
  bombTimer: 'now',
  // The plugin decides as a map starts, though turning it off ends a warmup that is running.
  warmup: 'next map',
  teamBalance: 'next round',
  allTalk: 'now',
  flashlight: 'now',
  footsteps: 'now',
  kickTeamKillers: 'now',
  deadView: 'now',
  roundTime: 'next round',
  freezeTime: 'next round',
  buyTime: 'next round',
  // The game gives start money to a player who joins a team. Players already in a team keep their own.
  startMoney: 'new players'
}

/** Values from `from` to `to`, `by` apart. */
function range(from: number, to: number, by: number): number[] {
  return Array.from({ length: Math.round((to - from) / by) + 1 }, (_, index) => from + index * by)
}

export type Steps = 'roundTime' | 'freezeTime' | 'buyTime' | 'startMoney'

/** The values each stepped rule walks through. Times are in quarter minutes, as the game shows them. */
export const steps: Record<Steps, readonly number[]> = {
  roundTime: range(1, 9, 0.25),
  freezeTime: range(0, 15, 1),
  buyTime: range(0.25, 5, 0.25),
  startMoney: [800, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 8000, 10000, 12000, 14000, 16000]
}

/**
 * Counter-Strike 1.6's own rules (the game library's defaults), except a round of two and a half minutes instead of
 * five, three seconds of freeze time instead of six, thirty seconds to buy instead of ninety, no shield, a countdown
 * for the planted bomb, and dead players watching their own team through its players' eyes rather than flying free or
 * watching the enemy.
 */
export function defaultRules(): Rules {
  return {
    friendlyFire: false,
    shield: false,
    bombTimer: true,
    warmup: true,
    teamBalance: true,
    allTalk: false,
    flashlight: false,
    footsteps: true,
    kickTeamKillers: true,
    deadView: 'eyes',
    roundTime: 2.5,
    freezeTime: 3,
    buyTime: 0.5,
    startMoney: 800
  }
}

/**
 * The next value up or down from `current`. A value between steps (from an edited profile) moves to the nearest
 * step that way; at either end it stays.
 */
export function step(values: readonly number[], current: number, direction: 1 | -1): number {
  const next = direction > 0 ? values.find(value => value > current) : values.findLast(value => value < current)
  return next ?? current
}

/** "15 s", "1 min", "2 min 30 s". */
export function formatMinutes(minutes: number): string {
  const whole = Math.floor(minutes)
  const seconds = Math.round((minutes - whole) * 60)
  if (!whole) return `${seconds} s`
  return seconds ? `${whole} min ${seconds} s` : `${whole} min`
}

export const formatMoney = (amount: number): string => '$' + amount.toLocaleString('en-US')

export const skills = ['Newbie', 'Average', 'Normal', 'Pro', 'Godlike'] as const

export const botApplies: Record<keyof Bots, Applies> = {
  enabled: 'now',
  fill: 'now',
  skill: 'now',
  playWhenEmpty: 'now',
  team: 'new bots'
}

export function defaultBots(): Bots {
  return { enabled: false, fill: 6, skill: 2, playWhenEmpty: false, team: 'any' }
}

/**
 * How many bots play beside `players` people on a team, as YaPB's fill quota works it out: up to `fill` players in
 * all, none on an empty server unless they play there too, and always one slot left free for the next person to join.
 */
export function botCount(bots: Bots, players: number, slots: number): number {
  if (!bots.enabled || (!bots.playWhenEmpty && players === 0)) return 0
  return Math.max(0, Math.min(bots.fill - players, slots - 1 - players))
}

/** Rules a game mode sets itself on every map, so a host's value would not hold, with the mode's name. */
const modeRules: Record<string, { name: string; rules: readonly (keyof Rules)[] }> = {
  zombie_plague: { name: 'Zombie Plague', rules: ['flashlight', 'buyTime', 'warmup'] },
  frag16_csdm: { name: 'CSDM', rules: ['warmup'] },
  frag16_gungame: { name: 'GunGame', rules: ['warmup'] }
}

/** The name of the chosen game mode that sets this rule itself, if any. */
export function setByMode(plugins: readonly string[], rule: keyof Rules): string | undefined {
  return plugins.map(id => modeRules[id]).find(mode => mode?.rules.includes(rule))?.name
}
