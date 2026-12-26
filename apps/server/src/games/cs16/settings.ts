// What a Counter-Strike 1.6 server has beyond the settings every game's server has: AMX Mod X and its plugins, the
// game's rules, YaPB's bots and whether players on the host's computer are admins. Types only, so pages may import it;
// config.ts checks them.
import type { CommonSettings, Plugin } from '../../shared/types.ts'

/**
 * Each plugin's settings, by plugin and then setting, as the IDs of the chosen values: `{ war3ft: { xp: 'saved' } }`.
 * Every setting in the catalog has a value, the default unless the host chose another, whether or not the plugin runs.
 */
export type PluginOptions = Record<string, Record<string, string>>

export type AmxxSettings = { enabled: boolean; plugins: string[]; options: PluginOptions }

/** Game rules a host can change, saved with the server and applied as console variables. */
export type Rules = {
  friendlyFire: boolean
  /** Counter-terrorists may buy the tactical shield. Needs AMX Mod X: the game has no setting for it. */
  shield: boolean
  /** The round timer counts down the planted bomb, which the game hides once it is planted. Needs AMX Mod X. */
  bombTimer: boolean
  /** The first round on a map is a warmup that ends in a fresh start. Classic and War3FT, with AMX Mod X. */
  warmup: boolean
  /** Moves players to even out the teams, which may differ by two at most. */
  teamBalance: boolean
  /** Both teams, and the dead, hear everyone. */
  allTalk: boolean
  flashlight: boolean
  footsteps: boolean
  /** Kicks players who kill teammates or hostages, and makes them sit out the next round. */
  kickTeamKillers: boolean
  /** Whom dead players may watch: their own team through its players' eyes, their own team in any view, or anyone. */
  deadView: 'eyes' | 'team' | 'any'
  /** Minutes, in quarter minutes. */
  roundTime: number
  /** Seconds. */
  freezeTime: number
  /** Minutes, in quarter minutes. */
  buyTime: number
  startMoney: number
}

/** Which team YaPB's bots join. */
export type BotTeam = 'any' | 'T' | 'CT'

/** YaPB bots, saved with the server. */
export type Bots = {
  enabled: boolean
  /** Bots join until the server has this many players, and one leaves each time a person joins. */
  fill: number
  /** 0 to 4, Newbie to Godlike. */
  skill: number
  /** Bots play on an empty server too. Off, they come when a person joins and leave with the last one. */
  playWhenEmpty: boolean
  team: BotTeam
}

/** A Counter-Strike 1.6 server's settings. `listed` also puts it on Xash3D's master servers. */
export type Cs16Settings = CommonSettings & {
  game: 'cs16'
  amxx: AmxxSettings
  rules: Rules
  bots: Bots
  /** Players joining from this computer are admins (desktop app only; Docker can't tell who is local). */
  localAdmin: boolean
}

/** What a Counter-Strike 1.6 server's pages get beyond the common snapshot. */
export type Cs16View = {
  catalog: Plugin[]
  amxxAvailable: boolean
  /** The installed game library doesn't fit the AMX Mod X build's gamedata, so its plugins can't read player data. */
  gamedataMismatch: boolean
  /** YaPB is in the engine folder. Engines installed before Frag16 Server shipped bots lack it until installBots runs. */
  botsInstalled: boolean
  /** How many maps have advertisement spots, for the advertisement plugin's summary. */
  advertMaps?: number
}
