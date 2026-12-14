// The game modes a server runs: Classic, or the one game mode plugin AMX Mod X runs. Shared by the main process, which
// reports a server's mode to frag16.com, and the Docker page's list of servers, which shows and sets it.
import type { Settings } from './types.ts'

/**
 * The game modes this server reports, by the ids frag16.com knows them by (`GAME_MODES` in packages/protocol). Released
 * servers send them, so an id is never renamed; a new mode goes at the end, there first.
 */
export const GAME_MODES = ['classic', 'zombie', 'war3', 'csdm', 'gungame'] as const
export type GameMode = (typeof GAME_MODES)[number]
/** The plugins that make a server a game mode (the catalog's tier 1), with that mode. A server with none is classic. */
export const MODE_PLUGINS: Readonly<Record<string, Exclude<GameMode, 'classic'>>> = {
  zombie_plague: 'zombie',
  war3ft: 'war3',
  frag16_csdm: 'csdm',
  frag16_gungame: 'gungame'
}
/** Each mode's name, as the page shows it. */
export const MODE_NAMES: Readonly<Record<GameMode, string>> = {
  classic: 'Classic',
  zombie: 'Zombie Plague',
  war3: 'War3FT',
  csdm: 'CSDM',
  gungame: 'GunGame'
}

export const isGameMode = (value: unknown): value is GameMode => GAME_MODES.includes(value as GameMode)

/** The mode a server runs: its game mode plugin's, when AMX Mod X runs one. Settings allow one at most. */
export function modeOf(settings: Pick<Settings, 'amxx'>): GameMode {
  if (!settings.amxx.enabled) return 'classic'
  return settings.amxx.plugins.map(id => MODE_PLUGINS[id]).find(mode => mode !== undefined) ?? 'classic'
}

/** The plugins with `mode`'s plugin in place of any other game mode's: none for Classic. The others stay. */
export function withMode(plugins: readonly string[], mode: GameMode): string[] {
  const kept = plugins.filter(id => MODE_PLUGINS[id] === undefined)
  const plugin = Object.keys(MODE_PLUGINS).find(id => MODE_PLUGINS[id] === mode)
  return plugin ? [...kept, plugin] : kept
}
