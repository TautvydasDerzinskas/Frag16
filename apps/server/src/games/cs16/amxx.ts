import fs from 'node:fs'
import path from 'node:path'
import { defaultRules } from './options.ts'
import { choiceCvars, chosen, pluginSettings } from './plugins.ts'
import type { AmxxSettings, PluginOptions, Rules } from './settings.ts'
import type { Plugin, PluginOption } from '../../shared/types.ts'
import { managedAddons } from './addons.ts'
import type { AdvertStore } from '../../main/advert-store.ts'
import { ADVERT_PICTURE_SETTING, pictureOf, pictureValue } from '../../shared/advert-picture.ts'
import { advertEditor, advertEditorPlugin, advertFiles, advertId, installAdvert } from '../../main/advert.ts'
import { library, metamodPlatform, moduleFile } from './libraries.ts'
import { build } from '../../main/runtime.ts'
import { climbs, killXp, quickXp, savedXp, startLevels, xpRates } from './war3.ts'
import * as zombie from './zombie.ts'

/** The systems native/build.py builds AMX Mod X for, as platform-arch. */
export const builtFor = ['darwin-arm64', 'linux-x64', 'win32-x64']
export const supported = builtFor.includes(process.platform + '-' + process.arch)
/** The bundle's folder under build/ in a checkout and under the app's resources: amxx-darwin-arm64, amxx-win32-x64… */
export const bundleName = 'amxx-' + process.platform + '-' + process.arch

/** GunGame's gun levels (native/plugins/gungame.inc): every level of its ladder but the grenade and the knife. */
export const gunLevels = 21

/** CSDM's and GunGame's choice of sides. The game library's free for all makes everyone an enemy. */
const freeForAll: PluginOption = {
  id: 'mode',
  name: 'Mode',
  description: 'Whether everyone fights everyone, or two teams fight each other.',
  choices: [
    {
      id: 'ffa',
      name: 'Free for all',
      description: 'Everyone is an enemy. Players come back at a spawn of either side, away from the others.',
      cvars: { mp_freeforall: '1' }
    },
    {
      id: 'teams',
      name: 'Teams',
      description: 'Terrorists against counter-terrorists, each back at their own spawns.',
      cvars: { mp_freeforall: '0' }
    }
  ]
}

// IDs double as filenames. Only plugins built with this runtime can be selected.
export const catalog: Plugin[] = [
  {
    id: 'ultimate_sounds',
    name: 'Ultimate Sounds',
    required: true,
    description: 'Announce round starts, streaks and the last player.'
  },
  { id: 'statsx', name: 'StatsX', required: true, description: 'Round totals and team scores. Try /rank or /top15.' },
  {
    id: 'votekick',
    name: 'Vote kick',
    required: true,
    description: 'A dead player with 5 kills can ask their team to vote a teammate off, once in 5 minutes.'
  },
  {
    id: 'nadedrop',
    name: 'Grenade drops',
    required: true,
    modules: ['fakemeta', 'hamsandwich'],
    description: 'Drop a grenade with G for someone else to pick up, one at a time. The dead drop all of theirs.'
  },
  {
    id: 'frag16_admin',
    name: 'Admins',
    required: true,
    description:
      'Admins and moderators you choose kick, ban, slap, change the map, start map votes and add bots. Press F2 in game.'
  },
  {
    id: 'zombie_plague',
    name: 'Zombie Plague 5.0.8',
    tier: 1,
    description:
      'Zombies infect humans in up to seven game modes, with classes, ammo packs and extra items. Press M for the menu.',
    // Its modes are plugins of its own list (zp50_gamemode_*). Infection is the one zp50_gamemodes falls back to, so it
    // stays; the others each come up now and then.
    options: [
      {
        id: 'modes',
        name: 'Modes',
        description: 'Which of its rounds can come up.',
        choices: [
          {
            id: 'all',
            name: 'All seven',
            description:
              'Mostly infection, and now and then multiple infection, swarm, nemesis, survivor, plague or armageddon.'
          },
          {
            id: 'infection',
            name: 'Infection only',
            description: 'Every round starts with one zombie, who infects the humans.',
            without: ['multi', 'swarm', 'nemesis', 'survivor', 'plague', 'armageddon'].map(
              mode => `zp50_gamemode_${mode}.amxx`
            )
          }
        ]
      }
    ],
    // Its media pack, the stock sounds and models its plugins and configs name, and the sky it switches to. Also
    // Half-Life's zombie, the default model zp50_class_zombie always precaches, and the hostage model with its
    // textures and the smoke sprite the game library precaches with it, for the hidden hostage
    // zp50_objective_remover spawns so rounds can end.
    precache: [
      'models/player/zombie_source/zombie_source.mdl',
      'models/glassgibs.mdl',
      'models/player/zombie/zombie.mdl',
      'models/scientist.mdl',
      'models/scientistt.mdl',
      'sprites/smoke.spr',
      ...['v_grenade_fire', 'v_grenade_flare', 'v_grenade_frost', 'v_grenade_infect', 'v_knife_zombie'].map(
        name => `models/zombie_plague/${name}.mdl`
      ),
      'sprites/flame.spr',
      'sprites/shockwave.spr',
      ...['bk', 'dn', 'ft', 'lf', 'rt', 'up'].map(side => `gfx/env/space${side}.tga`),
      ...[
        'ambience/3dmstart',
        'ambience/the_horror1',
        'ambience/the_horror2',
        'ambience/the_horror3',
        'ambience/the_horror4',
        'items/nvg_on',
        'items/smallmedkit1',
        'nihilanth/nil_alone',
        'nihilanth/nil_now_die',
        'nihilanth/nil_slaves',
        'nihilanth/nil_thelast',
        'player/bhit_helmet-1',
        'scientist/c1a0_sci_catscream',
        'scientist/scream01',
        'scientist/scream05',
        'scientist/scream20',
        'scientist/scream22',
        'warcraft3/frostnova',
        'warcraft3/impalehit',
        'warcraft3/impalelaunch1',
        'weapons/knife_hit1',
        'weapons/knife_hit2',
        'weapons/knife_hit3',
        'weapons/knife_hit4',
        'weapons/knife_hitwall1',
        'weapons/knife_slash1',
        'weapons/knife_slash2',
        'weapons/knife_stab',
        ...[
          'ambience',
          'grenade_explode',
          'grenade_infect',
          'nemesis1',
          'nemesis2',
          'survivor1',
          'survivor2',
          'thunder1',
          'thunder2',
          'win_humans1',
          'win_humans2',
          'zombie_brains1',
          'zombie_brains2',
          'zombie_fall1',
          'zombie_madness1',
          ...[1, 2, 3].map(n => `nemesis_pain${n}`),
          ...[3, 4, 5, 6, 7].map(n => `zombie_burn${n}`),
          ...[1, 2, 3, 4, 5].map(n => `zombie_die${n}`),
          ...[1, 2, 3].map(n => `zombie_infec${n}`),
          ...[1, 2, 3, 4, 5].map(n => `zombie_pain${n}`)
        ].map(name => `zombie_plague/${name}`)
      ].map(name => `sound/${name}.wav`)
    ]
  },
  {
    id: 'war3ft',
    name: 'Warcraft 3 Frozen Throne',
    tier: 1,
    modules: ['engine', 'fun'],
    description: 'Choose a race, earn XP and unlock skills. Type /war3menu in chat.',
    // War3FT's own two XP modes (wc3_save_xp): each has its own levels and XP for a kill, measured against a victim of
    // the same level. Saved XP goes to AMX Mod X's SQLite database in the server's engine folder. Their climbs follow
    // the XP rate and the start level.
    options: [
      {
        id: 'xp',
        name: 'XP',
        description: 'How fast players level up, and whether their levels last.',
        climbsBy: ['rate', 'start'],
        choices: [
          {
            id: 'quick',
            name: 'Quick',
            description: 'Levels last until the player leaves or the map changes.',
            tag: killXp(quickXp),
            climbs: climbs(quickXp),
            cvars: { wc3_save_xp: '0' }
          },
          {
            id: 'saved',
            name: 'Saved',
            description:
              'Each race keeps its XP between maps, restarts and visits, for 31 days after a player was last here.',
            tag: killXp(savedXp),
            climbs: climbs(savedXp),
            cvars: { wc3_save_xp: '1' },
            modules: ['sqlite']
          }
        ]
      },
      {
        id: 'rate',
        name: 'XP rate',
        description: 'How much XP each level needs.',
        choices: xpRates.map(({ id, name, multiplier }) => ({
          id,
          name,
          description: {
            normal: 'Each level needs the XP War3FT sets.',
            double: 'Each level needs half the XP, so players level up twice as fast.'
          }[id],
          cvars: { wc3_xp_multiplier: multiplier.toFixed(1) }
        }))
      },
      {
        id: 'start',
        name: 'Start level',
        description: 'The level each race starts at. With saved XP, a race a player already has XP for keeps it.',
        choices: startLevels.map(level => ({
          id: String(level),
          name: String(level),
          description: level
            ? `Each race starts with ${level} skill points to spend.`
            : 'Each race starts at level 0, with no skills.',
          cvars: { wc3_start_level: String(level) }
        }))
      }
    ],
    precache: [
      'wc3.css',
      'models/rpgrocket.mdl',
      ...[
        'ambience/flameburst1',
        'buttons/bell1',
        'buttons/blip1',
        'buttons/blip2',
        'buttons/button10',
        'buttons/spark1',
        'debris/beamstart1',
        'debris/beamstart2',
        'items/ammopickup1',
        'items/suitchargeok1'
      ].map(name => `sound/${name}.wav`),
      ...['agrunt1', 'blueflare2', 'gwave1', 'lgtning', 'nhth1', 'shockwave', 'smoke', 'snow', 'xfire', 'zbeam4'].map(
        name => `sprites/${name}.spr`
      )
    ]
  },
  {
    id: 'frag16_csdm',
    name: 'CSDM',
    tier: 1,
    modules: ['fun', 'fakemeta', 'hamsandwich'],
    description: 'Deathmatch: no rounds, back a second after dying with free guns of your choice. Type /guns in chat.',
    options: [freeForAll]
  },
  {
    id: 'frag16_gungame',
    name: 'GunGame',
    tier: 1,
    modules: ['fun', 'fakemeta', 'hamsandwich'],
    description: `Climb a ladder of ${gunLevels + 2} weapons. A knife kill steals a level; one on the last level wins.`,
    options: [
      freeForAll,
      {
        id: 'kills',
        name: 'Kills per level',
        description: 'The kills each gun takes. The grenade and the knife take one each.',
        default: '2',
        choices: [1, 2, 3].map(kills => ({
          id: String(kills),
          name: String(kills),
          description: ['A quick race.', 'The usual race.', 'A long race.'][kills - 1] ?? '',
          tag: `${gunLevels * kills + 2} kills to win`,
          cvars: { frag16_gg_kills: String(kills) }
        }))
      }
    ]
  },
  { id: 'welcome', name: 'Welcome message', description: 'Greet players in chat when they join.' },
  {
    id: 'ping_kicker',
    name: 'High ping kicker',
    description:
      'Warn players in chat while their ping is above the limit, and kick them if it stays there for 30 seconds. Admins are never kicked.',
    options: [
      {
        id: 'limit',
        name: 'Ping limit',
        description: 'The ping above which players are warned, then kicked.',
        default: '200',
        choices: [
          { ping: 150, description: 'Strict: for players near the server.' },
          { ping: 200, description: 'For most servers.' },
          { ping: 300, description: 'Lenient: for players far away or on slow connections.' }
        ].map(({ ping, description }) => ({
          id: String(ping),
          name: `${ping} ms`,
          description,
          cvars: { frag16_maxping: String(ping) }
        }))
      }
    ]
  },
  {
    id: advertId,
    name: 'Advertisement',
    description:
      'Hangs the frag16.com picture on walls at spots chosen for each map, for every player to see. Turn it off to remove the pictures.',
    modules: ['fakemeta'],
    options: [
      {
        id: ADVERT_PICTURE_SETTING,
        kind: 'picture',
        name: 'Picture',
        description: 'The picture the ads show: the frag16.com placeholder, or one you upload.',
        default: '',
        choices: []
      }
    ]
  }
]

const modes = catalog.filter(plugin => plugin.tier === 1).map(plugin => plugin.id)
// Game modes installed from their own folder with their own plugin list, not as one plugin file.
const packs = new Set(['zombie_plague'])
const war3Configs = ['war3FT.cfg', 'disable/item_gloves.cfg', 'disable/skill_orc_nade.cfg']
// Settings War3FT's config sets but this revision never registers: the server warned about each at every start.
const war3Unknown = new Set(['wc3_xp_weap_multiplier', 'wc3_xp_radius'])
// Settings Frag16 Server always gives War3FT, whatever its config ships.
const war3Fixed: Readonly<Record<string, string>> = {
  // Tell players the XP each kill, headshot and assist earns: the web client shows it as its XP pop-up.
  wc3_show_kill_obj: '1',
  // No name, race and health in the middle of the screen when the crosshair is on a player.
  wc3_show_player: '0'
}

/**
 * War3FT's config as Frag16 Server installs it: with the settings in `war3Fixed`, and without the settings War3FT
 * doesn't have. `choices`, the host's settings, replace the values of the lines that set them: War3FT runs its config
 * itself, after amxx.cfg, so the choices have to be in it.
 */
export function war3Config(text: string, choices: Readonly<Record<string, string>> = {}): string {
  const cvars = { ...choices, ...war3Fixed }
  return text
    .split('\n')
    .filter(line => !war3Unknown.has(line.trim().split(/\s+/)[0] ?? ''))
    .map(line =>
      line.replace(/^(\s*)(\w+)(\s+)("[^"]*"|\S+)/, (whole, space: string, name: string, gap: string) => {
        const value = cvars[name]
        return value === undefined ? whole : space + name + gap + value
      })
    )
    .join('\n')
}

/** The console variables the host's choices set for the plugins that are on, as amxx.cfg lines. */
export function optionCvars({ enabled, plugins, options }: AmxxSettings): string[] {
  if (!enabled) return []
  return catalog
    .filter(plugin => plugins.includes(plugin.id))
    .flatMap(plugin => Object.entries(choiceCvars(plugin, options)).map(([name, value]) => `${name} ${value}`))
}

const choose = (setting: PluginOption, value: unknown): string => chosen(setting, value)?.id ?? ''

/** The catalog's plugin with this id. An id the catalog doesn't have gets a plugin with no settings. */
const fromCatalog = (id: string): Plugin =>
  catalog.find(plugin => plugin.id === id) ?? { id, name: id, description: '' }

/**
 * A value for every setting in the catalog: the one given where it's one of the setting's choices, else the default.
 * Settings the catalog doesn't have are dropped.
 */
function normalizeOptions(input: unknown): PluginOptions {
  if (input !== undefined && (typeof input !== 'object' || input === null || Array.isArray(input))) {
    throw Error('Invalid AMX Mod X settings.')
  }
  const given = (input ?? {}) as Record<string, unknown>
  const options: PluginOptions = {}
  for (const plugin of catalog.filter(p => p.options?.length)) {
    const values = given[plugin.id]
    const chosen = typeof values === 'object' && values !== null ? (values as Record<string, unknown>) : {}
    options[plugin.id] = Object.fromEntries(
      (plugin.options ?? []).map(setting => [
        setting.id,
        setting.kind === 'picture' ? pictureValue(chosen[setting.id]) : choose(setting, chosen[setting.id])
      ])
    )
  }
  return options
}

/** The modules a plugin needs: its own, and those of every choice its settings have, whichever is chosen. */
function pluginModules(plugin: Plugin): string[] {
  const chosen = (plugin.options ?? []).flatMap(setting => setting.choices.flatMap(choice => choice.modules ?? []))
  return [...new Set([...(plugin.modules ?? []), ...chosen])]
}

export const required = catalog.filter(plugin => plugin.required).map(plugin => plugin.id)
// Frag16 Server's own plugin for the rules the game has no setting for (native/plugins/frag16_rules.sma). Every AMX Mod
// X server runs it, outside the catalog, with the CStrike module whose buy forward it uses.
export const rulesPlugin = 'frag16_rules.amxx'
/** Frag16 Server's plugin that warns about the final round and waits for it to end before the map changes. */
export const mapChangePlugin = 'frag16_mapchange.amxx'
// The first round on a map, for Classic and War3FT. Other modes own their round rules, respawns or progression.
export const warmupPlugin = 'frag16_warmup.amxx'
const classic = (plugins: readonly string[]) => !plugins.some(id => modes.includes(id))
const warmup = (plugins: readonly string[]) => classic(plugins) || plugins.includes('war3ft')
// Frag16 Server's own plugin that sends blood only to the players who want it (native/plugins/frag16_blood.sma), so a
// player who turns blood off draws none. Every AMX Mod X server runs it too, outside the catalog, with Fakemeta.
export const bloodPlugin = 'frag16_blood.amxx'
// Xash and ReGameDLL know which clients are bots, but don't publish that in userinfo for the web scoreboard.
export const botsPlugin = 'frag16_bots.amxx'
// Reinforce smoke grenades without replacing the client event.
export const smokePlugin = 'frag16_smoke.amxx'
export const smokeSprite = 'sprites/frag16_smoke.spr'
const coreModules = ['csx', 'cstrike', 'fakemeta']
/** The admin plugin's list of the server's maps, under amxmodx/data. */
export const mapList = 'frag16_maplist.ini'
// Gamedata the core and its modules read, under amxmodx/data in both the bundle and the server. The whole folder is
// installed. These files must be in it. Its offsets fit one ReGameDLL revision, which regamedll.txt names.
export const gamedata = [
  'gamedata/common.games/master.games.txt',
  'gamedata/common.games/virtual.games/cstrike/offsets-common.txt',
  'gamedata/common.games/entities.games/cstrike/offsets-cbaseplayer.txt'
]
// The game library this platform's engine runs, which the gamedata is measured for and Metamod loads.
export const gameLibrary = 'cstrike/dlls/' + (build?.[3] ?? 'cs_arm64.dylib')
export const sounds = [
  'godlike9',
  'headshot9',
  'holyshit',
  'humiliation',
  'killingspree',
  'ludacrisskill',
  'maytheforce9',
  'megakill9',
  'monsterkill9',
  'multikill9',
  'oneandonly9',
  'prepare',
  'rampage9',
  'ultrakill9',
  'wickedsick'
].map(name => name + '.wav')

/**
 * Checks AMX Mod X settings from disk or IPC and normalises them: required plugins are on where applicable, and every plugin
 * setting has a value.
 */
export function validateAmxx(input: unknown = { enabled: false, plugins: [] }): AmxxSettings {
  const value = input as Partial<AmxxSettings> | null
  if (
    typeof value?.enabled !== 'boolean' ||
    !Array.isArray(value.plugins) ||
    value.plugins.some(id => typeof id !== 'string') ||
    value.plugins.length > catalog.length + (value.plugins.includes('serverinfo') ? 1 : 0) ||
    new Set(value.plugins).size !== value.plugins.length ||
    value.plugins.some(id => id !== 'serverinfo' && !catalog.some(plugin => plugin.id === id))
  ) {
    throw Error('Invalid AMX Mod X settings.')
  }
  // Ignore the removed plugin in old profiles so they keep launching without restoring it.
  const chosen = value.plugins.filter(id => id !== 'serverinfo')
  if (modes.filter(id => chosen.includes(id)).length > 1) {
    throw Error('Choose only one gameplay mode per server.')
  }
  // Normalize old profiles, IPC submissions and launch plans identically.
  // Required entries cannot be removed by editing the JSON or disabling the core.
  const enabled = supported || value.enabled
  const deathmatch = chosen.includes('frag16_csdm')
  const plugins = catalog
    .filter(p => !(deathmatch && p.id === 'nadedrop') && ((enabled && p.required) || chosen.includes(p.id)))
    .map(p => p.id)
  return { enabled, plugins, options: normalizeOptions(value.options) }
}

// War3FT's and Zombie Plague's files are checked only when a server selects them, so a bundle built
// without them still runs every other plugin.
export function available(bundle: string | null, plugins: readonly string[] = [], editor = advertEditor()): boolean {
  const war3 = plugins.includes('war3ft')
  const checked = catalog.filter(p => !packs.has(p.id) && (p.id !== 'war3ft' || war3))
  return (
    !!bundle &&
    [
      library('metamod'),
      library('amxmodx'),
      rulesPlugin,
      mapChangePlugin,
      ...(warmup(plugins) ? [warmupPlugin] : []),
      bloodPlugin,
      botsPlugin,
      smokePlugin,
      smokeSprite,
      moduleFile('cstrike'),
      moduleFile('fakemeta'),
      ...checked.map(p => p.id + '.amxx'),
      ...checked.flatMap(p => pluginModules(p).map(moduleFile)),
      ...(plugins.includes('zombie_plague') ? zombie.required(bundle) : []),
      moduleFile('csx'),
      'csstats.amxx',
      'statsx.txt',
      ...gamedata,
      'regamedll.txt',
      ...(plugins.includes(advertId) || editor ? advertFiles : []),
      ...(editor ? [advertId + '.amxx', advertEditorPlugin] : []),
      ...(war3 ? ['war3FT.txt', 'wc3.css', ...war3Configs.map(file => 'war3ft/' + file)] : []),
      'source/ultimate_sounds.txt',
      ...sounds.map(file => 'source/sounds/' + file)
    ].every(file => fs.statSync(path.join(bundle, file), { throwIfNoEntry: false })?.isFile())
  )
}

/** The first selected plugin whose files this bundle lacks. */
export function unavailable(bundle: string | null, plugins: readonly string[]): Plugin | undefined {
  return catalog.find(p => plugins.includes(p.id) && !available(bundle, [p.id]))
}

/** The ReGameDLL commit a game library names in its "Build from" line, or null when it names none. */
export function gameRevision(library: string): string | null {
  const contents = fs.readFileSync(library, 'latin1')
  return /ReGameDLL_CS\/commit\/([0-9a-f]{7,40})\b/.exec(contents)?.[1] ?? null
}

/** Whether the server's game library was built from the ReGameDLL revision the bundle's gamedata was measured for. */
export function gamedataFits(root: string, bundle: string): boolean {
  const library = path.join(root, gameLibrary)
  if (!fs.existsSync(library)) return false
  const revision = gameRevision(library)
  const measured = fs.readFileSync(path.join(bundle, 'regamedll.txt'), 'utf8').trim()
  return !!revision && measured.startsWith(revision)
}

/**
 * Whether the server's game library was built from another ReGameDLL revision than the bundle's gamedata. Modules then
 * get no gamedata, so plugins that read player data, such as the rules plugin's buy checks, can't work. False while
 * the game library or the bundle is missing, since there is nothing to compare.
 */
export function gamedataMismatch(root: string, bundle: string | null): boolean {
  if (!bundle || !fs.existsSync(path.join(root, gameLibrary)) || !fs.existsSync(path.join(bundle, 'regamedll.txt')))
    return false
  return !gamedataFits(root, bundle)
}

/** The variables Frag16 Server's rules plugin reads, one "name value" line each, for amxx.cfg or the live console. */
export function pluginCvars(rules: Pick<Rules, 'shield' | 'bombTimer' | 'warmup'>): string[] {
  return [
    'frag16_shield ' + (rules.shield ? '1' : '0'),
    'frag16_bombtimer ' + (rules.bombTimer ? '1' : '0'),
    'frag16_warmup ' + (rules.warmup ? '1' : '0')
  ]
}

/** amxx.cfg, which AMX Mod X runs on every map once its plugins have registered their variables. */
export function writeAmxxConfig(
  root: string,
  rules: Pick<Rules, 'shield' | 'bombTimer' | 'warmup'>,
  amxx: AmxxSettings,
  localAdmin = false
): void {
  // Identify players by name on servers without Steam IDs.
  fs.writeFileSync(
    path.join(root, 'cstrike/addons/amxmodx/configs/amxx.cfg'),
    [
      'csstats_rank 0',
      ...pluginCvars(rules),
      'frag16_local_admin ' + (localAdmin ? '1' : '0'),
      ...optionCvars(amxx),
      ''
    ].join('\n')
  )
}

/**
 * Installs Metamod and AMX Mod X with the selected plugins, and returns the engine's arguments that load them. `maps`
 * are the server's maps, for the admin plugin's map list.
 */
export function prepare(
  root: string,
  bundle: string | null,
  settings: unknown,
  rules: Rules = defaultRules(),
  maps: readonly string[] = [],
  editor = advertEditor(),
  advertPictures: AdvertStore | null = null,
  localAdmin = false
): string[] {
  const amxx = validateAmxx(settings)
  const { enabled, plugins, options } = amxx
  if (!enabled) return []
  if (!bundle || !available(bundle, [], editor))
    throw Error('Required AMX Mod X files are missing. Reinstall Frag16 Server or run npm run build:amxx.')
  const missing = unavailable(bundle, plugins)
  if (missing) throw Error(`${missing.name} is not in this build yet. Turn it off, or run npm run build:amxx.`)

  const addons = managedAddons(root)
  for (const dir of [
    'metamod/dlls',
    'amxmodx/dlls',
    'amxmodx/configs',
    'amxmodx/modules',
    'amxmodx/plugins',
    'amxmodx/logs',
    'amxmodx/data/lang'
  ]) {
    fs.mkdirSync(path.join(addons, dir), { recursive: true })
  }
  const write = (file: string, contents: string) => fs.writeFileSync(path.join(addons, file), contents + '\n')
  const copy = (file: string, folder: string) =>
    fs.copyFileSync(path.join(bundle, file), path.join(addons, folder, file))
  copy(library('metamod'), 'metamod/dlls')
  copy(library('amxmodx'), 'amxmodx/dlls')
  for (const name of coreModules) copy(moduleFile(name), 'amxmodx/modules')
  copy(rulesPlugin, 'amxmodx/plugins')
  if (warmup(plugins)) copy(warmupPlugin, 'amxmodx/plugins')
  copy(mapChangePlugin, 'amxmodx/plugins')
  copy(bloodPlugin, 'amxmodx/plugins')
  copy(botsPlugin, 'amxmodx/plugins')
  copy(smokePlugin, 'amxmodx/plugins')
  fs.mkdirSync(path.join(root, 'cstrike', 'sprites'), { recursive: true })
  fs.copyFileSync(path.join(bundle, smokeSprite), path.join(root, 'cstrike', smokeSprite))
  installAdvert(
    root,
    addons,
    bundle,
    plugins.includes(advertId),
    maps,
    editor,
    advertPictures?.read(pictureOf(options))
  )
  copy('csstats.amxx', 'amxmodx/data')
  copy('statsx.txt', 'amxmodx/data/lang')
  // Replace the folder, so files a newer bundle no longer ships do not linger. Offsets measured for another game
  // library would read the wrong fields, so without a match modules find no gamedata and report it.
  fs.rmSync(path.join(addons, 'amxmodx/data/gamedata'), { recursive: true, force: true })
  if (gamedataFits(root, bundle)) {
    fs.cpSync(path.join(bundle, 'gamedata'), path.join(addons, 'amxmodx/data/gamedata'), { recursive: true })
  }
  copyLanguageAndSounds(root, bundle)
  write('metamod/config.ini', 'gamedll ' + path.posix.relative('cstrike', gameLibrary))
  write('metamod/plugins.ini', `${metamodPlatform()} addons/amxmodx/dlls/${library('amxmodx')}`)
  // 65536 disables the upstream bytecode optimizer on this interpreter.
  write(
    'amxmodx/configs/core.ini',
    [
      'optimizer 65536',
      'csstats addons/amxmodx/data/csstats.dat',
      'csstats_score addons/amxmodx/data/csstats.amxx'
    ].join('\n')
  )
  const modules = [...coreModules]
  for (const plugin of catalog.filter(p => plugins.includes(p.id))) {
    const extra = pluginSettings(plugin, options).flatMap(({ choice }) => choice.modules ?? [])
    for (const name of [...(plugin.modules ?? []), ...extra]) {
      modules.push(name)
      copy(moduleFile(name), 'amxmodx/modules')
    }
  }
  if (plugins.includes('war3ft')) {
    copy('war3FT.txt', 'amxmodx/data/lang')
    fs.copyFileSync(path.join(bundle, 'wc3.css'), path.join(root, 'cstrike/wc3.css'))
    const target = path.join(addons, 'amxmodx/configs/war3ft')
    fs.mkdirSync(path.join(target, 'disable'), { recursive: true })
    const cvars = choiceCvars(fromCatalog('war3ft'), options)
    for (const file of war3Configs) {
      const text = fs.readFileSync(path.join(bundle, 'war3ft', file), 'utf8')
      fs.writeFileSync(path.join(target, file), file === 'war3FT.cfg' ? war3Config(text, cvars) : text)
    }
  }
  // Plugin lists from an earlier launch would load their plugins again.
  for (const file of fs.readdirSync(path.join(addons, 'amxmodx/configs'))) {
    if (/^plugins-.+\.ini$/i.test(file)) fs.rmSync(path.join(addons, 'amxmodx/configs', file))
  }
  if (plugins.includes('zombie_plague')) {
    modules.push(...zombie.modules)
    for (const name of zombie.modules) copy(moduleFile(name), 'amxmodx/modules')
    const leftOut = pluginSettings(fromCatalog('zombie_plague'), options).flatMap(({ choice }) => choice.without ?? [])
    zombie.install(root, bundle, leftOut)
  }
  write('amxmodx/configs/modules.ini', [...new Set(modules)].join('\n'))
  writeAmxxConfig(root, rules, amxx, localAdmin)
  const files = plugins.filter(id => !packs.has(id)).map(id => id + '.amxx')
  // The placement editor, for development, shows the advertisement plugin's pictures, so it brings that plugin along.
  if (editor) files.push(...[advertId + '.amxx', advertEditorPlugin].filter(file => !files.includes(file)))
  for (const file of files) copy(file, 'amxmodx/plugins')
  // Warmup releases the first live round before map rotation sees its HLTV event.
  const core = [rulesPlugin, bloodPlugin, botsPlugin]
  if (warmup(plugins)) core.push(warmupPlugin)
  write('amxmodx/configs/plugins.ini', [...core, mapChangePlugin, smokePlugin, ...files].join('\n'))
  write(
    'amxmodx/data/' + mapList,
    ['; Written by Frag16 Server: the maps admins can change to and vote on.', ...maps].join('\n')
  )
  return ['-dll', 'addons/metamod/dlls/' + library('metamod')]
}

function copyLanguageAndSounds(root: string, bundle: string): void {
  const game = path.join(root, 'cstrike')
  const target = path.join(game, 'sound/frag16')
  fs.mkdirSync(target, { recursive: true })
  for (const file of sounds) {
    fs.copyFileSync(path.join(bundle, 'source/sounds', file), path.join(target, file))
  }
  fs.copyFileSync(
    path.join(bundle, 'source/ultimate_sounds.txt'),
    path.join(game, 'addons/amxmodx/data/lang/ultimate_sounds.txt')
  )
}
