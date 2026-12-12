const path = require('node:path')
const fs = require('node:fs')
const { validate } = require('./config')
const { build, installed } = require('./runtime')

const { prepare } = require('./amxx')

function checkData(folder, map) {
  if (!folder) throw Error('Choose a game folder in Settings.')
  for (const required of ['valve/gfx.wad', 'cstrike/liblist.gam', 'cstrike/maps/' + map + '.bsp']) {
    if (!fs.statSync(path.join(folder, required), { throwIfNoEntry: false })?.isFile()) {
      throw Error(`Missing ${required}. Choose the parent folder of valve and cstrike.`)
    }
  }
}

function writeConfig(root, name) {
  // Xash executes server.cfg after command-line cvars. Shadow the stock file
  // in our writable overlay so a map change also keeps these settings.
  fs.writeFileSync(path.join(root, 'cstrike', 'server.cfg'),
    [`hostname "${name}"`, 'sv_lan 1', 'public 0', 'sv_cheats 0', 'sv_aim 0',
      'sv_query_rate_limit 4', 'mp_timelimit 0', ''].join('\n'))
}

function checkMaps({ folder, map, rotate, pool }) {
  checkData(folder, map)
  if (rotate) for (const entry of pool) checkData(folder, entry.map)
}

function plan(data, root, bundle) {
  const settings = validate(data)
  const { port, map, name, slots, lan, folder } = settings
  checkMaps(settings)
  if (!installed(root)) throw Error('Install Xash3D in Settings first.')
  writeConfig(root, name)
  const args = [...prepare(root, bundle, settings.amxx), '-dedicated', '-nowriteconfig', '-noip6', '-ip', lan ? '0.0.0.0' : '127.0.0.1',
    '-port', String(port), '-rodir', folder, '-game', 'cstrike',
    '+sv_lan', '1', '+public', '0', '+maxplayers', String(slots), '+map', map]
  const env = { ...process.env }
  if (process.platform === 'darwin') {
    env.DYLD_LIBRARY_PATH = root
    env.DYLD_FRAMEWORK_PATH = root
  } else if (process.platform === 'linux') {
    env.LD_LIBRARY_PATH = root
  }
  return { file: path.join(root, build[2]), args, options: { cwd: root, env } }
}

module.exports = { plan, checkData, checkMaps, writeConfig }
