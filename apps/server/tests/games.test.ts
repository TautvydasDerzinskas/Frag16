import assert from 'node:assert/strict'
import test from 'node:test'
import { defaults, validate } from '../src/main/config.ts'
import { driverOf } from '../src/main/games.ts'
import { allModes, GAME_IDS, gameOfMode, GAMES, modeInfo } from '../src/shared/games.ts'
import { GAME_MODES } from '../src/shared/modes.ts'

test('every game mode belongs to one game, with words for it', () => {
  const offered = Object.values(GAMES).flatMap(game => game.modes.map(mode => mode.id))
  assert.deepEqual(offered.toSorted(), [...GAME_MODES].toSorted())
  assert.deepEqual(allModes(), [...GAME_MODES])
  for (const mode of GAME_MODES) {
    assert.ok(gameOfMode(mode).modes.some(info => info.id === mode))
    assert.ok(modeInfo(mode).name && modeInfo(mode).text)
  }
})

test('every game has a driver and its own sections', () => {
  for (const id of GAME_IDS) {
    assert.equal(GAMES[id].id, id)
    assert.equal(typeof driverOf(id).plan, 'function')
    assert.ok(GAMES[id].sections.includes('general'), `${id} servers have a name and a port to change`)
  }
})

test('settings name their game, and those saved before there was a choice run Counter-Strike', () => {
  const { game: _game, ...old } = defaults()
  assert.equal(defaults('zombie').game, 'cs16')
  assert.equal(validate(old).game, 'cs16')
  assert.throws(() => validate({ ...old, game: 'chess' }), /Choose a game/)
})
