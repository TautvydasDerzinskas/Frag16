// Frag16 Server's side of the admin plugin (native/plugins/frag16_admin.sma): its files under amxmodx/data, read for
// the Players section and the Admins section. While the server is stopped Frag16 Server edits the admins file itself; while
// it runs, changes go through the plugin's console commands instead, so the two never write the file at once.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { AdminAction, AdminView, Player, Role, Team } from '../../shared/types.ts'
import { managedAddons } from './addons.ts'

export const roles: readonly Role[] = ['moderator', 'admin', 'owner']
export const teams: readonly Team[] = ['T', 'CT', 'SPEC']
export const adminsFile = 'frag16_admins.ini'
export const playersFile = 'frag16_players.ini'
/** How long an invite code works, in minutes. */
export const inviteMinutes = 10
/** The longest ban the host can give, in minutes: a year. 0 bans until the ban is lifted. */
export const longestBan = 525_600

/** The plugin's data folder in an engine folder. */
export const dataDir = (root: string): string => path.join(root, 'cstrike', 'addons', 'amxmodx', 'data')

const types = ['admin', 'invite', 'ban'] as const
const matches = ['key', 'password', 'code', 'id', 'ip', 'name'] as const
/** A line of the admins file. `until` is in Unix seconds, 0 for ever; `role` is '' for a ban. */
export type Entry = {
  type: (typeof types)[number]
  id: number
  role: Role | ''
  match: (typeof matches)[number]
  value: string
  secret: string
  until: number
  name: string
  by: string
}

const header = [
  "; Frag16 Server's admins, invite codes and bans: Frag16 Server writes this while the server is stopped, the frag16_admin plugin while it runs.",
  '; type, id, role, matched by, value, password hash, until (Unix time, 0 for ever), name, made by'
]

export const sha256 = (text: string): string => crypto.createHash('sha256').update(text).digest('hex')

/** A line's fields as AMX Mod X's parse() reads them: quoted ones with their spaces, others up to a space. */
export function fields(line: string): string[] {
  return [...line.matchAll(/"([^"]*)"|(\S+)/g)].map(([, quoted, bare]) => quoted ?? bare ?? '')
}

/** The entries in the file's text that the plugin would load: well formed, and not run out at `now` (milliseconds). */
export function parseEntries(text: string, now = Date.now()): Entry[] {
  const entries: Entry[] = []
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith(';')) continue
    const parts = fields(trimmed)
    if (parts.length !== 9) continue
    const [type = '', id, role = '', match = '', value = '', secret = '', until, name = '', by = ''] = parts
    const known = <T extends string>(list: readonly T[], item: string): item is T => list.includes(item as T)
    if (!known(types, type) || !known(matches, match)) continue
    const ends = Number(until)
    const rank = role.toLowerCase()
    if (!Number.isInteger(ends) || (ends && ends * 1000 <= now) || (type !== 'ban' && !known(roles, rank))) continue
    entries.push({
      type,
      id: Number(id) || 0,
      role: known(roles, rank) ? rank : '',
      match,
      value,
      secret,
      until: ends,
      name,
      by
    })
  }
  return entries
}

/** A name or text as the file can hold it: no double quotes or line breaks, as the plugin writes them. */
const clean = (text: string) => text.replace(/"/g, "'").replace(/[\r\n]/g, ' ')

export function formatEntries(entries: readonly Entry[]): string {
  const quote = (value: string | number) => `"${clean(String(value))}"`
  return (
    [
      ...header,
      ...entries.map(entry =>
        [entry.type, entry.id, entry.role, entry.match, entry.value, entry.secret, entry.until, entry.name, entry.by]
          .map(quote)
          .join(' ')
      )
    ].join('\n') + '\n'
  )
}

export function readEntries(root: string, now = Date.now()): Entry[] {
  try {
    return parseEntries(fs.readFileSync(path.join(dataDir(root), adminsFile), 'utf8'), now)
  } catch {
    return []
  }
}

export function writeEntries(root: string, entries: readonly Entry[]): void {
  if (!fs.existsSync(path.join(root, 'cstrike'))) throw Error('Install the engine first, under Game files.')
  managedAddons(root)
  fs.mkdirSync(dataDir(root), { recursive: true })
  fs.writeFileSync(path.join(dataDir(root), adminsFile), formatEntries(entries))
}

const order = (role: Role | '') => roles.indexOf(role as Role)

/** What the Admins section shows: admins by role, most first, then by name; invites and bans as they were made. */
export function view(entries: readonly Entry[]): AdminView {
  const role = (entry: Entry) => entry.role as Role
  return {
    admins: entries
      .filter(entry => entry.type === 'admin')
      .sort((a, b) => order(b.role) - order(a.role) || a.name.localeCompare(b.name))
      .map(entry => ({
        id: entry.id,
        role: role(entry),
        name: entry.name,
        via: entry.match === 'password' ? 'password' : 'key',
        by: entry.by
      })),
    invites: entries
      .filter(entry => entry.type === 'invite')
      .map(entry => ({ id: entry.id, role: role(entry), until: entry.until * 1000 })),
    bans: entries
      .filter(entry => entry.type === 'ban')
      .map(entry => ({ id: entry.id, name: entry.name, until: entry.until * 1000, by: entry.by }))
  }
}

// Letters and digits that can't be mistaken for each other when read out: no I, O, 0 or 1.
const codeLetters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/** A new invite code, as players type it: "7K2-QX9". */
export function inviteCode(random: (max: number) => number = crypto.randomInt): string {
  const letters = Array.from({ length: 6 }, () => codeLetters[random(codeLetters.length)])
  return letters.slice(0, 3).join('') + '-' + letters.slice(3).join('')
}

/** An invite code as the plugin keeps it: upper case, without dashes or spaces (frag16_admin.inc's oa_code). */
export const normalCode = (code: string): string => code.replace(/[-\s]/g, '').toUpperCase()

const isUserid = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) > 0 && (value as number) < 1_000_000
const isRole = (value: unknown): value is Role => roles.includes(value as Role)

/** A player name an admin signs in with: what the game allows, less what the file can't hold. */
export function checkName(name: unknown): string {
  if (typeof name !== 'string' || !name.trim() || name.length > 31 || /["\\\p{Cc}]/u.test(name)) {
    throw Error('Enter a player name of up to 31 characters, without quotes or backslashes.')
  }
  return name.trim()
}

/** A password players type as `setinfo _pw "..."`: no quotes or backslashes, which userinfo can't hold. */
export function checkPassword(password: unknown): string {
  if (typeof password !== 'string' || password.length < 4 || password.length > 32 || /["\\\p{Cc}]/u.test(password)) {
    throw Error('Choose a password of 4 to 32 characters, without quotes or backslashes.')
  }
  return password
}

/** Checks an action from the page. */
export function validateAction(input: unknown): AdminAction {
  const action = (input ?? {}) as Record<string, unknown>
  const userid = () => {
    if (!isUserid(action.userid)) throw Error('That player has left.')
    return action.userid
  }
  const role = () => {
    if (!isRole(action.role)) throw Error('Choose a role: moderator, admin or owner.')
    return action.role
  }
  switch (action.kind) {
    case 'grant':
      return { kind: 'grant', userid: userid(), role: role() }
    case 'revoke':
      return { kind: 'revoke', userid: userid() }
    case 'kick':
      return { kind: 'kick', userid: userid() }
    case 'team':
      if (!teams.includes(action.team as Team)) throw Error('Choose a team: T, CT or spectators.')
      return { kind: 'team', userid: userid(), team: action.team as Team }
    case 'ban': {
      const minutes = action.minutes
      if (!Number.isInteger(minutes) || (minutes as number) < 0 || (minutes as number) > longestBan) {
        throw Error('Ban for up to a year, or until you lift it.')
      }
      return { kind: 'ban', userid: userid(), minutes: minutes as number }
    }
    case 'invite':
      return { kind: 'invite', role: role() }
    case 'password':
      return { kind: 'password', name: checkName(action.name), password: checkPassword(action.password), role: role() }
    case 'remove':
      if (!Number.isInteger(action.id) || (action.id as number) <= 0) throw Error('That entry is gone.')
      return { kind: 'remove', id: action.id as number }
    default:
      throw Error('Unknown admin action.')
  }
}

/** The plugin's console command for an action, while the server runs. An invite carries its new code. */
export function consoleCommand(action: AdminAction, code = ''): string {
  switch (action.kind) {
    case 'grant':
      return `oa_grant ${action.userid} ${action.role}`
    case 'revoke':
      return `oa_revoke ${action.userid}`
    case 'team':
      return `oa_team ${action.userid} ${action.team}`
    case 'kick':
      return `oa_kick ${action.userid}`
    case 'ban':
      return `oa_ban ${action.userid} ${action.minutes}`
    case 'invite':
      return `oa_invite ${normalCode(code)} ${action.role} ${inviteMinutes}`
    case 'password':
      return `oa_password "${action.name}" ${sha256(action.password)} ${action.role}`
    case 'remove':
      return `oa_remove ${action.id}`
  }
}

/** The entries after an action taken while the server is stopped. Actions on players need it running. */
export function applyOffline(entries: readonly Entry[], action: AdminAction, code = '', now = Date.now()): Entry[] {
  const id = Math.max(0, ...entries.map(entry => entry.id)) + 1
  const base = { secret: '', until: 0, name: '', by: 'Frag16 Server' }
  switch (action.kind) {
    case 'invite':
      return [
        ...entries,
        {
          ...base,
          type: 'invite',
          id,
          role: action.role,
          match: 'code',
          value: sha256(normalCode(code)),
          until: Math.floor(now / 1000) + inviteMinutes * 60
        }
      ]
    case 'password': {
      const value = action.name.toLowerCase()
      // One password per name: a new one replaces it.
      return [
        ...entries.filter(entry => !(entry.type === 'admin' && entry.match === 'password' && entry.value === value)),
        {
          ...base,
          type: 'admin',
          id,
          role: action.role,
          match: 'password',
          value,
          secret: sha256(action.password),
          name: action.name
        }
      ]
    }
    case 'remove':
      return entries.filter(entry => entry.id !== action.id)
    default:
      throw Error('Start the server to act on its players.')
  }
}

/** The players file's lines: each player's user ID, role and whether a bot, by name. */
export function parsePlayers(text: string): Map<string, { userid: number; role?: Role; bot: boolean }> {
  const players = new Map<string, { userid: number; role?: Role; bot: boolean }>()
  for (const line of text.split(/\r?\n/)) {
    const [userid, role, bot, name] = fields(line)
    if (name === undefined || !isUserid(Number(userid))) continue
    const rank = roles[Number(role) - 1]
    players.set(name, { userid: Number(userid), ...(rank ? { role: rank } : {}), bot: bot === '1' })
  }
  return players
}

/**
 * The query's roster with what the plugin knows of each player. Names match: the plugin writes the names the engine
 * keeps, which are unique on a server. Players the plugin hasn't written yet stay as they are.
 */
export function withRoles(roster: readonly Player[], players: ReturnType<typeof parsePlayers>): Player[] {
  return roster.map(player => {
    const known = players.get(player.name.replace(/"/g, "'"))
    return known ? { ...player, ...known } : player
  })
}

/** Reads the players file, or nothing when the plugin hasn't written one. */
export function readPlayers(root: string): ReturnType<typeof parsePlayers> {
  try {
    return parsePlayers(fs.readFileSync(path.join(dataDir(root), playersFile), 'utf8'))
  } catch {
    return new Map()
  }
}

/** When the admins file last changed, or 0 when there is none. */
export function changedAt(root: string): number {
  return fs.statSync(path.join(dataDir(root), adminsFile), { throwIfNoEntry: false })?.mtimeMs ?? 0
}
