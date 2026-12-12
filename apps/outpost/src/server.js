const { EventEmitter } = require('node:events')
const { spawn } = require('node:child_process')
const { createInterface } = require('node:readline')
const { stripVTControlCharacters } = require('node:util')
const { query, queryPlayers, checkPort } = require('./query')
const { maps } = require('./config')
const { checkData } = require('./launch')

const pluginReady = new Map([
  ['[Outpost] Ultimate Sounds 1.7 ready', 'ultimate_sounds'],
  ['[Outpost] StatsX ready', 'statsx'],
  ['[Outpost] War3FT ready', 'war3ft'],
  ['[Outpost] Zombie Plague Infection ready', 'zombie_plague']
])

function schedule({ rotate, pool }, current, started) {
  if (!rotate) return {}
  const index = pool.findIndex(item => item.map === current)
  // A manually selected guest map runs for 20 minutes, then rejoins the pool.
  const minutes = pool[index]?.minutes ?? 20
  return { next: pool[(index + 1) % pool.length].map, until: started + minutes * 60000 }
}

class Server extends EventEmitter {
  state = { status: 'Offline' }
  logs = []
  run = null

  constructor(launcher) {
    super()
    this.launcher = launcher
  }

  update(status, details = {}) {
    this.state = { status, ...details }
    this.emit('state', this.state)
  }

  log(message, level = 'info') {
    const line = { time: Date.now(), level, message: message.slice(0, 2048) }
    this.logs.push(line)
    if (this.logs.length > 500) this.logs.shift()
    this.emit('log', line)
  }

  async start(settings) {
    if (this.run) throw Error('A server is already active.')
    const run = { settings, readyPlugins: new Set() }
    this.run = run
    this.update('Starting')
    try {
      const launch = this.launcher(settings)
      await checkPort(settings.port, settings.lan)
      if (this.run !== run) return
      this.log(`Starting ${settings.map} on UDP port ${settings.port}.`)
      const child = spawn(launch.file, launch.args, { windowsHide: true, ...launch.options })
      run.child = child
      child.stdin.on('error', () => {}) // The child can exit while quit is in flight.
      for (const stream of [child.stdout, child.stderr]) {
        createInterface({ input: stream }).on('line', text => {
          text = stripVTControlCharacters(text).replace(/^\[\d\d:\d\d:\d\d\] /, '')
          if (text.startsWith('[Outpost] AMX Mod X core loaded')) run.amxxLoaded = true
          if (text.includes('-------- Mapchange to ')) run.readyPlugins.clear()
          if (pluginReady.has(text)) run.readyPlugins.add(pluginReady.get(text))
          if (text.trim()) this.log(text, 'output')
        })
      }
      child.once('error', e => {
        run.failure = e.message
      })
      run.closed = new Promise(resolve => {
        child.once('close', (code, signal) => {
          clearInterval(run.timer)
          clearTimeout(run.fallback)
          this.run = null
          if (run.stopping) {
            this.log('Server stopped.')
            this.update('Offline')
          } else {
            this.fail(run.failure || 'Server exited (' + (signal || code) + '). See the console for details.')
          }
          resolve()
        })
      })
      run.deadline = Date.now() + 30000
      run.timer = setInterval(() => this.poll(run, settings.port), 2000)
    } catch (error) {
      if (this.run === run) {
        this.run = null
        this.fail(error.message)
      }
    }
  }

  fail(message) {
    this.log(message, 'error')
    this.update('Failed', { error: message })
  }

  configure(settings) {
    const run = this.run
    if (run.settings.name !== settings.name) {
      run.child.stdin.write(`hostname "${settings.name}"\n`)
    }
    if (JSON.stringify(run.settings.pool) !== JSON.stringify(settings.pool) ||
        run.settings.rotate !== settings.rotate) run.mapSince = Date.now()
    run.settings = settings
  }

  changeMap(map) {
    if (this.state.status !== 'Online') throw Error('The server must be online to change maps.')
    if (!maps.includes(map)) throw Error('Choose a supported map.')
    checkData(this.run.settings.folder, map)
    this.log('Changing map to ' + map + '…')
    this.run.mapSince = Date.now()
    this.run.child.stdin.write('changelevel ' + map + '\n')
  }

  command(value) {
    if (typeof value !== 'string') throw Error('Expected a command.')
    const text = value.trim()
    const diagnostics = this.run?.settings.amxx?.enabled ? ['meta list', 'amxx version', 'amxx plugins', 'amxx modules'] : []
    if (text === 'help') {
      this.log('Commands: status, users, say <message>, changelevel <map>, clear, help' + diagnostics.map(cmd => ', ' + cmd).join(''))
      return
    }
    if (this.state.status !== 'Online') throw Error('Start the server before sending a command.')
    if (text.startsWith('changelevel ')) return this.changeMap(text.slice(12))
    const allowed = ['status', 'users', ...diagnostics].includes(text) ||
      /^say [\p{L}\p{N} .,!?_-]{1,120}$/u.test(text)
    if (!allowed) throw Error('Unknown command or invalid arguments. Type help for commands.')
    this.log('> ' + text, 'input')
    this.run.child.stdin.write(text + '\n')
  }

  async poll(run, port) {
    const info = await query(port)
    const roster = info?.players ? await queryPlayers(port) : []
    if (this.run !== run || run.stopping) return
    if (info) {
      if (this.state.status !== 'Online') this.log('Server is responding. Ready for players.', 'success')
      run.since ||= Date.now()
      run.deadline = Date.now() + 10000
      if (run.map !== info.map) {
        if (run.settings.amxx?.enabled) {
          if (run.amxxLoaded) run.child.stdin.write('amxx plugins\n')
          else this.log('AMX Mod X did not confirm startup. Check the console output.', 'error')
        }
        run.map = info.map
        run.mapSince = Date.now()
      }
      const rotation = schedule(run.settings, info.map, run.mapSince)
      const unconfirmed = [...pluginReady.values()].filter(id =>
        run.settings.amxx?.plugins.includes(id) && !run.readyPlugins.has(id))
      this.update('Online', { ...info, roster, amxxLoaded: !!run.amxxLoaded, unconfirmed, since: run.since, ...rotation })
      if (Date.now() >= rotation.until) {
        try {
          this.changeMap(rotation.next)
        } catch (e) {
          this.log(e.message, 'error')
          run.mapSince = Date.now()
        }
      }
    } else if (Date.now() > run.deadline && this.state.status !== 'No response') {
      this.log('No reply from Xash3D. Check server output and UDP port forwarding.', 'error')
      this.update('No response')
    }
  }

  async stop() {
    const run = this.run
    if (!run) return
    if (!run.child) {
      this.run = null
      this.update('Offline')
      return
    }
    if (run.stopping) return run.closed
    run.stopping = true
    clearInterval(run.timer)
    this.update('Stopping')
    run.child.stdin.end('quit\n')
    run.fallback = setTimeout(() => {
      run.child.kill('SIGKILL')
    }, 2000)
    return run.closed
  }
}

module.exports = { Server, schedule }
