// Counter-Strike 1.6's modes: Classic, or the one game mode plugin AMX Mod X runs. Pure, so pages may import it.
import type { GameMode } from '../../shared/modes.ts'
import type { Cs16Settings } from './settings.ts'

export type Cs16Mode = 'classic' | 'zombie' | 'war3' | 'csdm' | 'gungame'

/** The plugins that make a server a game mode (the catalog's tier 1), with that mode. A server with none is classic. */
export const MODE_PLUGINS: Readonly<Record<string, Exclude<Cs16Mode, 'classic'>>> = {
  zombie_plague: 'zombie',
  war3ft: 'war3',
  frag16_csdm: 'csdm',
  frag16_gungame: 'gungame'
}

/** The mode a server runs: its game mode plugin's, when AMX Mod X runs one. Settings allow one at most. */
export function modeOf(settings: Pick<Cs16Settings, 'amxx'>): Cs16Mode {
  if (!settings.amxx.enabled) return 'classic'
  return settings.amxx.plugins.map(id => MODE_PLUGINS[id]).find(mode => mode !== undefined) ?? 'classic'
}

/** The plugins with `mode`'s plugin in place of any other game mode's: none for Classic. The others stay. */
export function withMode(plugins: readonly string[], mode: GameMode): string[] {
  const kept = plugins.filter(id => MODE_PLUGINS[id] === undefined)
  const plugin = Object.keys(MODE_PLUGINS).find(id => MODE_PLUGINS[id] === mode)
  return plugin ? [...kept, plugin] : kept
}

/** The settings running `mode`. Their maps are fitted to it when the settings are checked (config.ts). */
export const inMode = <T extends Pick<Cs16Settings, 'amxx'>>(settings: T, mode: GameMode): T => ({
  ...settings,
  amxx: { ...settings.amxx, plugins: withMode(settings.amxx.plugins, mode) }
})
