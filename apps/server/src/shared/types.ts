// Types shared by the main process, the preload bridge and the renderer.
import type { GameId } from './games.ts'
import type { GameMode } from './modes.ts'
import type { ShownRelease } from '../../../../packages/protocol/src/releases.ts'

/**
 * Each plugin's settings, by plugin and then setting, as the IDs of the chosen values: `{ war3ft: { xp: 'saved' } }`.
 * Every setting in the catalog has a value, the default unless the host chose another, whether or not the plugin runs.
 */
export type PluginOptions = Record<string, Record<string, string>>

export type AmxxSettings = { enabled: boolean; plugins: string[]; options: PluginOptions }

export type PoolEntry = { map: string; minutes: number }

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

export type Settings = {
  /** Which game the server runs. */
  game: GameId
  name: string
  map: string
  slots: number
  port: number
  /** Listens on every network interface, not only this computer. */
  lan: boolean
  /** Listed on Xash3D's master servers and open to players on the internet. Needs `lan`. */
  listed: boolean
  folder: string
  rotate: boolean
  pool: PoolEntry[]
  amxx: AmxxSettings
  rules: Rules
  bots: Bots
  /** Players joining from this computer are admins (desktop app only; Docker can't tell who is local). */
  localAdmin: boolean
}

export type Plugin = {
  id: string
  name: string
  description: string
  required?: boolean
  tier?: number
  /**
   * Files the plugin makes every client download (it precaches them), relative to the game folder: stock files
   * resolve in cstrike/ then valve/, others are the plugin's own. The web client's manifest lists them, so the game
   * never falls back to its own slow downloader. Measured from a browser join with the plugin on.
   */
  precache?: readonly string[]
  /** AMX Mod X modules it needs beyond the ones every server loads (csx, cstrike), loaded only where it runs. */
  modules?: readonly string[]
  /** Settings the host chooses for it. They apply when the server starts. */
  options?: readonly PluginOption[]
}

/** One of a plugin's settings: a choice of a few values, one of them the default. */
export type PluginOption = {
  id: string
  name: string
  description: string
  /** Without a kind, a choice of a few values. A picture is one the host uploads: its value is the picture's hash, or '' for the built-in one. */
  kind?: 'picture'
  /** Empty for a picture. */
  choices: readonly PluginChoice[]
  /** The id of the choice a server has until its host picks one. Without it, the first choice. */
  default?: string
  /**
   * The plugin's other settings whose choices change this setting's climbs, by id. Each choice's `climbs` are keyed by
   * those settings' choice ids, joined with spaces in this order; without any, by ''.
   */
  climbsBy?: readonly string[]
}

export type PluginChoice = {
  id: string
  name: string
  /** What the choice means for players, in a sentence. */
  description: string
  /** A figure beside the choice's name, such as the XP a kill earns. */
  tag?: string
  /**
   * The kills it takes to reach each level, from level 1 up (0 for a level a player starts at), keyed as the setting's
   * `climbsBy` says. When a setting's choices have these, the Plugins tab draws each climb on the choice's card.
   */
  climbs?: Readonly<Record<string, readonly number[]>>
  /** Console variables the choice sets while its plugin is on, by name. */
  cvars?: Readonly<Record<string, string>>
  /** AMX Mod X modules the plugin needs with this choice, beyond its own. */
  modules?: readonly string[]
  /** Plugins of a game mode's own plugin list that the choice leaves out, by file name. */
  without?: readonly string[]
}

export type LogLevel = 'info' | 'error' | 'success' | 'output' | 'input'

export type LogEntry = { time: number; level: LogLevel; message: string }

/**
 * A player, as the server's query answers. With the admin plugin running, also their user ID (for the admin
 * commands), their role and whether they are a bot.
 */
export type Player = { name: string; score: number; seconds: number; userid?: number; role?: Role; bot?: boolean }

/** The admin plugin's roles, from least to most. */
export type Role = 'moderator' | 'admin' | 'owner'

/** A saved admin: known by their web client's secret ("key") or by name and password. */
export type AdminEntry = { id: number; role: Role; name: string; via: 'key' | 'password'; by: string }
/** An invite code waiting to be used. The code itself is shown once, when it is made: only its hash is kept. */
export type InviteEntry = { id: number; role: Role; until: number }
/** A ban; `until` is 0 for one that lasts until it is lifted. */
export type BanEntry = { id: number; name: string; until: number; by: string }
/** The Admins section: the admin plugin's file, without the hashes. Times are in milliseconds. */
export type AdminView = { admins: AdminEntry[]; invites: InviteEntry[]; bans: BanEntry[] }

export type Team = 'T' | 'CT' | 'SPEC'
/** What the host can do from the Players section and the Admins section. Player actions need the server online. */
export type AdminAction =
  | { kind: 'grant'; userid: number; role: Role }
  | { kind: 'revoke'; userid: number }
  | { kind: 'team'; userid: number; team: Team }
  | { kind: 'kick'; userid: number }
  /** Minutes; 0 bans until the ban is lifted. */
  | { kind: 'ban'; userid: number; minutes: number }
  | { kind: 'invite'; role: Role }
  | { kind: 'password'; name: string; password: string; role: Role }
  /** Removes an admin, cancels an invite or lifts a ban. */
  | { kind: 'remove'; id: number }
/** The list after an action, and the new invite code after an invite. */
export type AdminResult = AdminView & { code?: string }

export type ServerStatus = 'Offline' | 'Starting' | 'Online' | 'No response' | 'Stopping' | 'Failed'

/** What a server says about itself. `players` counts bots too. */
export type ServerInfo = { name: string; map: string; players: number; slots: number; bots?: number }

export type ServerState = Partial<ServerInfo> & {
  status: ServerStatus
  error?: string
  roster?: Player[]
  amxxLoaded?: boolean
  unconfirmed?: string[]
  since?: number
  next?: string
  until?: number
  /** When the admin plugin last changed its file, while it runs, so the Admins section can read it again. */
  adminsChanged?: number
}

export type MapPackStatus = {
  version: string | null
  available: string | null
  downloading: boolean
  /** A running server still uses the previous copy. */
  pending: boolean
}

export type Snapshot = {
  servicePort?: number
  settings: Settings
  maps: string[]
  catalog: Plugin[]
  amxxAvailable: boolean
  /** The installed game library doesn't fit the AMX Mod X build's gamedata, so its plugins can't read player data. */
  gamedataMismatch: boolean
  installed: boolean
  /** The installed engine is another build than the one this version of Frag16 Server was tested with. */
  engineOutdated: boolean
  /** YaPB is in the engine folder. Engines installed before Frag16 Server shipped bots lack it until installBots runs. */
  botsInstalled: boolean
  address: string
  state: ServerState
  logs: LogEntry[]
  hasTray: boolean
  gameData: GameData
  mapPack: MapPackStatus
  /** The server's place on frag16.com's list while it's online and listed; absent otherwise. */
  listing?: Listing
  updates: Updates
  /** How many maps have advertisement spots, for the advertisement plugin's summary. */
  advertMaps?: number
}

/** How this Frag16 Server was installed, which decides how it updates. */
export type Install = 'desktop' | 'docker'

/**
 * The version check: checking, up to date, an update out, no answer from GitHub (offline, or on a LAN), or a local
 * build with no release version to compare.
 */
export type UpdateStatus = 'checking' | 'current' | 'available' | 'unreachable' | 'development'

/** The version check and What's new, as the main process sees them (main/updates.ts). */
export type Updates = {
  /** This app's version. */
  running: string
  install: Install
  status: UpdateStatus
  /** The newest release, once GitHub has answered. */
  latest: string | null
  /** How many releases came out after this one, while an update is out. */
  behind: number
  /** When GitHub last answered, in milliseconds. */
  checkedAt: number | null
  /** The desktop app's installer of the newest release for this system, or that release's page; null in Docker. */
  download: { url: string; system: string | null } | null
  /** Newest first, with which ones this install runs and which its host hasn't seen. */
  releases: ShownRelease[]
  /** Unseen releases: the bell lights while there are any. */
  unread: number
}

/** Where a listed server stands with frag16.com: being checked, on the list, or kept off it and why. */
export type Listing = { status: 'checking' | 'listed' | 'problem'; text: string }

/** Valve's game data: whether the game folder holds it, whether this host can download it from Steam, and whether
 * it is downloading now. */
export type GameData = { found: boolean; steam: boolean; downloading: boolean }

/** A download's progress: its stage (downloading, verifying…) and bytes. */
export type Progress = { stage: string; done: number; total: number }

/** What the preload script exposes to the renderer as `window.frag16`. */
export type Frag16Api = {
  mac: boolean
  /** The page runs in a browser, served by the Docker image's web server, not in the desktop app. */
  web: boolean
  snapshot(): Promise<Snapshot>
  browse(): Promise<string | undefined>
  save(settings: Settings): Promise<Snapshot>
  install(): Promise<Snapshot>
  /** Replaces the engine with the build this version was tested with. The server must be stopped. */
  updateEngine(): Promise<Snapshot>
  installBots(): Promise<Snapshot>
  downloadGame(): Promise<Snapshot>
  refreshMaps(): Promise<Snapshot>
  start(): Promise<void>
  stop(): Promise<void>
  command(text: string): Promise<void>
  changeMap(map: string): Promise<void>
  admins(): Promise<AdminView>
  adminAction(action: AdminAction): Promise<AdminResult>
  /** Saves whether players on this computer are admins, and applies it to a running server at once. */
  localAdmin(on: boolean): Promise<Snapshot>
  clear(): Promise<void>
  copy(kind: 'address' | 'logs'): Promise<void>
  hide(): Promise<unknown>
  /** The play page's address, where this Frag16 Server serves one (the Docker image built with apps/play), or null. */
  playPage(): Promise<string | null>
  /** Turns a picture, fitted to the advertisement size, into a stored sprite; the setting's value is its hash. */
  advertPicture(image: AdvertImage): Promise<AdvertPictureInfo>
  /** A stored picture, or the built-in one for ''. */
  advertPreview(hash: string): Promise<AdvertPictureInfo>
  /** Asks GitHub for the newest release now, unless it was asked in the last minute. */
  checkUpdates(): Promise<Updates>
  /** The host opened What's new: the newest release counts as seen. */
  seenUpdates(): Promise<Updates>
  onState(callback: (state: ServerState) => void): void
  onLog(callback: (entry: LogEntry) => void): void
  onRefresh(callback: (snapshot: Snapshot) => void): void
  /** A download's progress, then null when it ends. */
  onProgress(callback: (progress: Progress | null) => void): void
}

/** IPC channels the renderer may invoke; each maps to an `Frag16Api` method of the same name. */
export const channels = [
  'snapshot',
  'browse',
  'save',
  'install',
  'updateEngine',
  'installBots',
  'downloadGame',
  'refreshMaps',
  'start',
  'stop',
  'command',
  'changeMap',
  'admins',
  'adminAction',
  'localAdmin',
  'clear',
  'copy',
  'checkUpdates',
  'seenUpdates',
  'advertPicture',
  'advertPreview'
] as const

/** A picture the page decoded: raw RGBA bytes as base64, 4 per pixel. */
export type AdvertImage = { width: number; height: number; data: string; dither?: boolean }

/** A stored advertisement picture, as the settings page shows it. `hash` is '' for the built-in one. */
export type AdvertPictureInfo = {
  hash: string
  width: number
  height: number
  /** Has see-through areas. */
  transparent: boolean
  colors: number
  /** The sprite file's size in bytes. */
  bytes: number
  /** The picture as the game draws it: RGBA, as base64. */
  pixels: string
}

/** One server on the Docker page's list of the servers its container runs. */
export type FleetServer = {
  id: number
  name: string
  game: GameId
  mode: GameMode
  map: string
  port: number
  slots: number
  status: ServerStatus
  /** Players, bots among them, while it's online. */
  players: number
  bots: number
  /** Why it failed, when it did. */
  error?: string
  /** On frag16.com's list now. */
  listed: boolean
  /** Its engine and the game data are in place, so it can start. */
  ready: boolean
}

/** The Docker page's list: every server the container runs, and what they share. */
export type Fleet = {
  servers: FleetServer[]
  /** The most servers one container runs. */
  max: number
  /** The page's own port, which no server may take. */
  webPort: number
  servicePort?: number
  /** The port a new server gets unless the host types another, or null when none is free. */
  nextPort: number | null
  gameData: GameData
  mapPack: MapPackStatus
  /** Where the game data is, for every server. */
  folder: string
  updates: Updates
}

/** What the host chooses for a server on the list: its name, mode, port and player slots. */
export type ServerDraft = { name: string; mode: GameMode; port: number; slots: number }
/** A new server, with the server whose rules, bots and maps it starts from, or null for the defaults. */
export type NewServer = ServerDraft & { from: number | null }
/** New choices for the server with this id. */
export type ServerEdit = ServerDraft & { id: number }

/** The calls the Docker page's list makes, at /api/<name>; a server's own page makes `channels` under its path. */
export const fleetChannels = [
  'servers',
  'addServer',
  'editServer',
  'removeServer',
  'startServer',
  'stopServer',
  'downloadGame',
  'refreshMaps',
  'checkUpdates',
  'seenUpdates'
] as const
