// Game rules: defaults, the values each one may take and when a change reaches a running server. Shared by the main
// process, which checks and applies them, and the renderer, which draws their controls.
import type { Rules } from './types.ts'

/** When a change saved while the server runs takes effect. */
export type Applies = 'now' | 'next round'

export const ruleApplies: Record<keyof Rules, Applies> = {
  friendlyFire: 'now', shield: 'now', teamBalance: 'next round', allTalk: 'now', flashlight: 'now', footsteps: 'now',
  kickTeamKillers: 'now', deadView: 'now', roundTime: 'next round', freezeTime: 'next round', buyTime: 'next round',
  startMoney: 'next round'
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

/** Counter-Strike 1.6's own rules, except a round of two and a half minutes instead of five, and no shield. */
export function defaultRules(): Rules {
  return {
    friendlyFire: false, shield: false, teamBalance: true, allTalk: false, flashlight: true, footsteps: true,
    kickTeamKillers: true, deadView: 'team', roundTime: 2.5, freezeTime: 6, buyTime: 1.5, startMoney: 800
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

/** Rules a game mode sets itself on every map, so a host's value would not hold, with the mode's name. */
const modeRules: Record<string, { name: string; rules: readonly (keyof Rules)[] }> = {
  zombie_plague: { name: 'Zombie Plague', rules: ['flashlight', 'buyTime'] }
}

/** The name of the chosen game mode that sets this rule itself, if any. */
export function setByMode(plugins: readonly string[], rule: keyof Rules): string | undefined {
  return plugins.map(id => modeRules[id]).find(mode => mode?.rules.includes(rule))?.name
}
