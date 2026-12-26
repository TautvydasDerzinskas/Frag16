// Counter-Strike 1.6 in the main process: Xash3D with ReGameDLL, asked about itself the way Steam's server browser
// asks (query.ts), on Valve's game files (game-folder.ts, downloaded by steam.ts).
import type { GameDriver } from '../driver.ts'
import { install, installed, outdated, updateEngine } from '../../main/runtime.ts'
import { defaults, validate } from './config.ts'
import { pictureOf } from '../../shared/advert-picture.ts'
import { control, modeProblem } from './control.ts'
import { hasGameData } from './game-folder.ts'
import { plan, refreshConfig } from './launch.ts'
import { query, queryPlayers } from './query.ts'
import * as run from './run.ts'
import type { Cs16Settings } from './settings.ts'
import { downloadGame, NO_STEAM } from './steam.ts'

export const cs16Driver: GameDriver<Cs16Settings, run.Cs16Notes> = {
  engine: 'Xash3D',
  runtime: { installed, outdated, install, update: updateEngine },
  canDownload: steam => !!steam,
  noDownload: NO_STEAM,
  download: (steam, ...rest) => (steam ? downloadGame(steam, ...rest) : Promise.reject(Error(NO_STEAM))),
  control,
  problem: modeProblem,
  pictures: settings => [pictureOf(settings.amxx.options)],
  defaults,
  validate,
  refresh: refreshConfig,
  plan,
  query,
  players: queryPlayers,
  hasData: hasGameData,
  begin: run.begin,
  heard: run.heard,
  configure: run.configure,
  downloadFrom: run.downloadFrom,
  changeMap: run.changeMap,
  commands: run.commands,
  mapChanged: run.mapChanged,
  online: run.online,
  answered: run.answered,
  rotate: run.rotate
}
