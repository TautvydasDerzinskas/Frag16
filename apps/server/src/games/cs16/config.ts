// A Counter-Strike 1.6 server's settings: a new server's, and the check of those from disk or a page.
import { validateAmxx } from '../../main/amxx.ts'
import { extraMaps } from '../../main/map-pack.ts'
import { defaultBots, defaultRules } from '../../shared/game.ts'
import { ALL_MAPS, fitMaps, startingMaps } from '../../shared/maps.ts'
import type { GameMode } from '../../shared/modes.ts'
import { commonSettings } from '../settings.ts'
import { validateBots } from './bots.ts'
import { cs16 } from './game.ts'
import { withMode } from './modes.ts'
import { validateRules } from './rules.ts'
import type { Cs16Settings } from './settings.ts'

/** A new server's settings, running `mode` on the first of the maps it offers. */
export function defaults(mode: GameMode = 'classic'): Cs16Settings {
  const plain = validateAmxx()
  const amxx = validateAmxx({ ...plain, plugins: withMode(plain.plugins, mode) })
  return {
    game: cs16.id,
    name: 'My CS 1.6 Server',
    ...startingMaps(mode),
    slots: cs16.slots,
    port: cs16.port,
    lan: false,
    listed: false,
    folder: '',
    rotate: false,
    amxx,
    rules: defaultRules(),
    bots: defaultBots(),
    localAdmin: true
  }
}

/**
 * Checks settings from disk or a page (untrusted) and returns a clean copy, with a map and rotation its game mode
 * offers (fitMaps): a mode change takes the server off the other mode's maps. `pack` is Frag16's map pack, where this
 * build has it.
 */
export function validate(data: Record<string, unknown>, pack: string | null = null): Cs16Settings {
  const extra = extraMaps(pack)
  const common = commonSettings(data, [...ALL_MAPS, ...extra])
  // New servers start with it on (defaults). Profiles saved before this setting existed keep it off: an update must not
  // make admins of players who reach the server through a tunnel on this computer.
  const localAdmin = data.localAdmin ?? false
  if (typeof localAdmin !== 'boolean') throw Error('Invalid admin setting.')
  return fitMaps(
    {
      game: cs16.id,
      ...common,
      amxx: validateAmxx(data.amxx),
      rules: validateRules(data.rules),
      bots: validateBots(data.bots, common.slots),
      localAdmin
    },
    extra
  )
}
