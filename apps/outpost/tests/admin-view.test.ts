import assert from 'node:assert/strict'
import test from 'node:test'
import { actionNote, adminCount, canAct, menuBack, playerMenu, timeLeft, viaText } from '../src/renderer/admins-view.ts'
import type { Player } from '../src/shared/types.ts'

const viper = { name: 'Viper', score: 3, seconds: 60, userid: 5, bot: false }
const labels = (player: Player & { userid: number }, level: Parameters<typeof playerMenu>[1]) =>
  playerMenu(player, level).items.map(item => item.label + (item.disabled ? ' (now)' : '') + (item.open ? ' >' : ''))

test("a player's menu: roles, a team, a kick and a ban, a level at a time; bots only move", () => {
  assert.deepEqual(labels(viper, 'root'), ['Make admin… >', 'Move to… >', 'Kick', 'Ban… >'])
  assert.equal(playerMenu(viper, 'root').title, 'Viper')
  assert.equal(playerMenu(viper, 'root').back, false)
  assert.deepEqual(labels({ ...viper, role: 'admin' }, 'root')[0], 'Change role… >')
  // Bots fill the server, so a bot kicked comes straight back.
  assert.deepEqual(labels({ ...viper, bot: true }, 'root'), ['Move to… >'])
  // The role the player has shows as theirs; a player with one can lose it.
  assert.deepEqual(labels(viper, 'role'), ['Owner', 'Admin', 'Moderator'])
  assert.deepEqual(labels({ ...viper, role: 'admin' }, 'role'), ['Owner', 'Admin (now)', 'Moderator', 'No role'])
  assert.deepEqual(playerMenu({ ...viper, role: 'admin' }, 'role').items.at(-1)?.action, { kind: 'revoke', userid: 5 })
  assert.deepEqual(
    playerMenu(viper, 'team').items.map(item => item.action),
    [
      { kind: 'team', userid: 5, team: 'T' },
      { kind: 'team', userid: 5, team: 'CT' },
      { kind: 'team', userid: 5, team: 'SPEC' }
    ]
  )
  assert.deepEqual(
    playerMenu(viper, 'ban').items.map(item => item.action),
    [30, 1440, 10080, 0].map(minutes => ({ kind: 'ban', userid: 5, minutes }))
  )
  assert.ok(playerMenu(viper, 'ban').back)
})

test('Esc goes back up a level, and closes the menu from the top', () => {
  assert.equal(menuBack('ban'), 'root')
  assert.equal(menuBack('role'), 'root')
  assert.equal(menuBack('root'), undefined)
})

test('only players the admin plugin has listed get a menu', () => {
  assert.equal(canAct(viper), true)
  assert.equal(canAct({ name: 'New', score: 0, seconds: 1 }), false)
})

test('what the host is told after an action, and how long bans and invites have left', () => {
  assert.equal(actionNote({ kind: 'grant', userid: 5, role: 'admin' }, 'Viper'), 'Viper is now an admin.')
  assert.equal(actionNote({ kind: 'grant', userid: 5, role: 'moderator' }, 'Viper'), 'Viper is now a moderator.')
  assert.equal(actionNote({ kind: 'ban', userid: 5, minutes: 1440 }, 'Viper'), 'Banned Viper for a day.')
  assert.equal(actionNote({ kind: 'ban', userid: 5, minutes: 0 }, 'Viper'), 'Banned Viper until you lift it.')
  assert.equal(actionNote({ kind: 'team', userid: 5, team: 'CT' }, 'Viper'), 'Moved Viper to the counter-terrorists.')
  const now = 1_000_000_000
  assert.equal(timeLeft(0, now), 'Until lifted')
  assert.equal(timeLeft(now + 8 * 60_000 - 1, now), '8 min left')
  assert.equal(timeLeft(now + 1000, now), '1 min left')
  assert.equal(timeLeft(now + 5 * 3_600_000, now), '5 h left')
  assert.equal(timeLeft(now + 7 * 86_400_000, now), '7 days left')
  assert.equal(adminCount(1, 0), '1 admin')
  assert.equal(adminCount(3, 2), '3 admins, 2 invites')
  assert.equal(viaText('password'), 'Name and password')
})
