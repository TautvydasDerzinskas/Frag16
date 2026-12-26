// Counter-Strike 1.6 as the pages show it. Its main-process side is driver.ts.
import { type GameMode, MODE_NAMES } from '../../shared/modes.ts'
import type { Game, ModeInfo, Picture } from '../game.ts'

const mode = (id: GameMode, text: string, picture: Picture | null): ModeInfo => ({
  id,
  name: MODE_NAMES[id],
  text,
  picture
})

export const cs16 = {
  id: 'cs16',
  name: 'Counter-Strike 1.6',
  port: 27015,
  slots: 22,
  sections: ['roster', 'terminal', 'rotation', 'rules', 'bots', 'plugins', 'admins', 'general'],
  modes: [
    mode('classic', 'Bombs and hostages', null),
    mode('war3', 'Races and ultimates', 'war3'),
    mode('zombie', 'Outlast the infection', 'zombie'),
    mode('csdm', 'Back in a second', 'csdm'),
    mode('gungame', 'A gun every two kills', 'gungame')
  ]
} as const satisfies Game
