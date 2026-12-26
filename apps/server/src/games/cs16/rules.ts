// Game rules on the server: checking them from disk or IPC, and the console variables that set them.
import { defaultRules, steps } from '../../shared/game.ts'
import type { Rules } from '../../shared/types.ts'

const switches = [
  'friendlyFire',
  'shield',
  'bombTimer',
  'warmup',
  'teamBalance',
  'allTalk',
  'flashlight',
  'footsteps',
  'kickTeamKillers'
] as const

/**
 * Checks game rules from disk or IPC (untrusted) and returns a clean copy. A rule missing from an older profile
 * takes its default; a rule of the wrong kind or out of range is refused.
 */
export function validateRules(input: unknown): Rules {
  if (input === undefined) return defaultRules()
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw Error('Invalid game rules.')
  const value = input as Partial<Record<keyof Rules, unknown>>
  const rules = defaultRules()
  for (const key of switches) {
    const given = value[key]
    if (given === undefined) continue
    if (typeof given !== 'boolean') throw Error('Invalid game rules.')
    rules[key] = given
  }
  if (value.deadView !== undefined) {
    if (value.deadView !== 'eyes' && value.deadView !== 'team' && value.deadView !== 'any')
      throw Error('Invalid game rules.')
    rules.deadView = value.deadView
  }
  const numbers = {
    roundTime: 'Round time',
    freezeTime: 'Freeze time',
    buyTime: 'Buy time',
    startMoney: 'Start money'
  } as const
  for (const [key, label] of Object.entries(numbers) as [keyof typeof numbers, string][]) {
    const given = value[key]
    if (given === undefined) continue
    const allowed = steps[key]
    const [min = 0, max = 0] = [allowed[0], allowed.at(-1)]
    // Times go in quarter minutes and freeze time in seconds; money may be any whole amount in range.
    const exact = key === 'startMoney' ? Number.isInteger(given) : allowed.includes(given as number)
    if (typeof given !== 'number' || given < min || given > max || !exact) throw Error(`${label} is out of range.`)
    rules[key] = given
  }
  return rules
}

const flag = (on: boolean): string => (on ? '1' : '0')

/**
 * The game's console variables that set these rules, one "name value" line each, for server.cfg or the live console.
 * The shield, the bomb countdown and the warmup are Frag16 Server's AMX Mod X plugin's (amxx.pluginCvars).
 */
export function ruleCvars(rules: Rules): string[] {
  // The game library's camera modes: 0 anyone, 1 own team only, 2 own team in first person only (no free look).
  const camera = { eyes: '2', team: '1', any: '0' }[rules.deadView]
  return [
    'mp_friendlyfire ' + flag(rules.friendlyFire),
    'mp_autoteambalance ' + flag(rules.teamBalance),
    // Teams may differ by two players with balance on, by any number with it off.
    'mp_limitteams ' + (rules.teamBalance ? '2' : '0'),
    'sv_alltalk ' + flag(rules.allTalk),
    'mp_flashlight ' + flag(rules.flashlight),
    'mp_footsteps ' + flag(rules.footsteps),
    // Kicks after three team kills. The game's other penalty, sitting out a round (mp_tkpunish), stays off as it ships.
    'mp_autokick ' + flag(rules.kickTeamKillers),
    'mp_forcecamera ' + camera,
    'mp_forcechasecam ' + camera,
    'mp_roundtime ' + rules.roundTime,
    'mp_freezetime ' + rules.freezeTime,
    'mp_buytime ' + rules.buyTime,
    'mp_startmoney ' + rules.startMoney
  ]
}

/** The lines of `after` that `before` lacks: the console commands that bring a server from one to the other. */
export function changes(before: readonly string[], after: readonly string[]): string[] {
  return after.filter(line => !before.includes(line))
}
