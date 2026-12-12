const api = window.outpost
const $ = selector => document.querySelector(selector)
const dialog = $('dialog')
const logs = $('#logs')
let settings, maps, installed, state, timer, installing = false
let amxxAvailable, savingPlugins = false

document.body.classList.toggle('mac', api.mac)

function notify(message) {
  if (dialog.open) {
    $('#error').textContent = message
    return
  }
  clearTimeout(timer)
  $('#toast').textContent = message
  $('#toast').hidden = false
  timer = setTimeout(() => { $('#toast').hidden = true }, 3400)
}

function handle(selector, action, event = 'click') {
  $(selector).addEventListener(event, async e => {
    e.preventDefault()
    try { await action() } catch (error) { notify(error.message) }
  })
}

function element(tag, text) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  return node
}

function choices(select, current) {
  select.replaceChildren(...maps.map(map => new Option(map, map)))
  select.value = current
}

function append(entry) {
  const scroll = logs.scrollHeight - logs.scrollTop - logs.clientHeight < 30
  const row = element('div')
  const labels = { output: 'GAME', info: 'INFO', error: 'ERROR', success: 'OK', input: 'CMD' }
  row.className = entry.level
  row.append(element('time', new Date(entry.time).toTimeString().slice(0, 8)),
    element('em', labels[entry.level]), element('span', entry.message))
  logs.append(row)
  if (logs.childElementCount > 500) logs.firstElementChild.remove()
  if (scroll) logs.scrollTop = logs.scrollHeight
}

function duration(seconds) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(part => String(part).padStart(2, '0')).join(':')
}

function tick() {
  const seconds = state.since ? Math.floor((Date.now() - state.since) / 1000) : 0
  $('#uptime').textContent = duration(Math.max(0, seconds))
  const left = Math.max(0, Math.ceil((state.until - Date.now()) / 1000))
  $('#next').textContent = state.next ? 'Next: ' + state.next + ' · ' + duration(left) : ''
}

function players() {
  const list = state.roster || []
  $('#empty').hidden = list.length > 0
  $('#roster table').hidden = !list.length
  $('#empty').textContent = state.players ? 'Waiting for player details…' :
    state.status === 'Online' ? 'No players connected yet.' : 'Players will appear here when the server is online.'
  $('#roster tbody').replaceChildren(...list.map(player => {
    const row = element('tr')
    for (const value of [player.name, player.score, player.seconds < 0 ? 'Bot' : duration(player.seconds)]) {
      row.append(element('td', value))
    }
    return row
  }))
}

function active() {
  return !['Offline', 'Failed'].includes(state.status)
}

function render(value) {
  state = value
  const busy = active() && value.status !== 'Online'
  const setup = !installed || !settings.folder
  $('#status').textContent = value.status
  $('#status').dataset.status = value.status
  $('#name').textContent = value.name || settings.name
  $('#name').title = $('#name').textContent
  $('#players').textContent = value.players ?? 0
  $('#slots').textContent = value.slots || settings.slots
  $('#networkType').textContent = settings.lan ? 'LAN' : 'Local only'
  $('#map').disabled = busy
  $('#map').value = value.map || settings.map
  $('#settings').disabled = busy
  $('#savePool').disabled = busy
  $('#toggle').disabled = value.status === 'Stopping'
  $('#toggle').classList.toggle('running', active())
  $('#toggle use').setAttribute('href', active() ? '#stop' : setup ? '#gear' : '#play')
  $('#toggle span').textContent = active() ? 'Stop server' : setup ? 'Set up server' : 'Start server'
  tick()
  players()
  renderPlugins()
  if (value.error) notify(value.error)
}

function apply(data) {
  settings = data.settings
  installed = data.installed
  amxxAvailable = data.amxxAvailable
  $('#address span').textContent = data.address
  render(data.state)
}

function createPlugins(catalog) {
  for (const { id, name, description, required, tier } of catalog) {
    const row = element('label')
    row.className = 'plugin-row'
    const title = element('span', name)
    const detail = element('span', description)
    detail.className = 'detail'
    title.append(detail)
    const input = element('input')
    Object.assign(input, { type: 'checkbox', role: 'switch', value: id, ariaLabel: name })
    input.dataset.required = String(!!required)
    // Tier 1 plugins are whole game modes; only one can run on a server.
    input.dataset.mode = String(tier === 1)
    if (tier === 1) {
      const badge = element('span', 'Game mode')
      badge.className = 'mode'
      badge.title = 'Only one game mode runs at a time'
      title.insertBefore(badge, detail)
    }
    if (required) {
      const badge = element('span')
      badge.className = 'required'
      badge.innerHTML = '<svg aria-hidden="true"><use href="#lock"/></svg>Always on'
      title.insertBefore(badge, detail)
      input.disabled = true
    }
    row.append(title, input)
    $('#pluginOptions').append(row)
  }
}

function renderPlugins() {
  const { enabled, plugins } = settings.amxx
  const locked = active() || savingPlugins
  const status = $('#amxxStatus')
  status.textContent = !amxxAvailable ? 'Unavailable' : !enabled ? 'Off' :
    state.status !== 'Online' ? 'Enabled' : state.amxxLoaded ? 'Loaded' : 'Unconfirmed'
  status.classList.toggle('loaded', !!state.amxxLoaded)
  const inputs = document.querySelectorAll('#pluginOptions input')
  for (const input of inputs) {
    input.checked = amxxAvailable && plugins.includes(input.value)
    const missing = state.unconfirmed?.includes(input.value)
    input.parentElement.classList.toggle('unconfirmed', !!missing)
    const badge = input.parentElement.querySelector('.required')
    if (badge) badge.hidden = !amxxAvailable || !!missing
    input.disabled = input.dataset.required === 'true' || locked || !enabled || !amxxAvailable
  }
  $('#pluginCount').textContent = amxxAvailable ? plugins.length + ' of ' + inputs.length + ' enabled' : ''
  $('#inspectPlugins').hidden = !state.amxxLoaded
  $('#pluginHint').textContent = !amxxAvailable ? 'This feature requires the Apple Silicon build with AMX Mod X.' :
    state.unconfirmed?.length ? 'Plugin startup unconfirmed. Check the console for errors.' :
    active() ? 'Stop the server to change plugins.' :
    'Optional plugins save automatically and apply on start. One game mode at a time.'
}

$('#plugins').addEventListener('change', async event => {
  const changed = event.target
  if (changed.checked && changed.dataset.mode === 'true') {
    for (const other of document.querySelectorAll('#pluginOptions input[data-mode="true"]')) {
      if (other !== changed) other.checked = false
    }
  }
  const plugins = Array.from(document.querySelectorAll('#pluginOptions input:checked'), input => input.value)
  const amxx = { enabled: true, plugins }
  savingPlugins = true
  try {
    for (const input of document.querySelectorAll('#plugins input')) input.disabled = true
    apply(await api.save({ ...settings, amxx }))
  } catch (error) {
    notify(error.message)
  } finally {
    savingPlugins = false
    renderPlugins()
  }
})

handle('#inspectPlugins', async () => {
  $('[data-panel="terminal"]').click()
  await api.command('amxx plugins')
})

function showEngine() {
  $('#install').hidden = installed
  $('#engineState').textContent = installed ? 'Engine and CS server module installed' :
    installing ? 'Downloading and verifying files…' : 'Download engine and CS module from GitHub.'
  for (const id of ['install', 'save', 'dismiss', 'cancel']) $('#' + id).disabled = installing
  $('#browse').disabled = active() || installing
  $('#install').textContent = installing ? 'Installing…' : 'Install engine'
}

function configure() {
  $('#serverName').value = settings.name
  $('#mapChoice').value = settings.map
  $('#maxPlayers').value = settings.slots
  $('#port').value = settings.port
  $('#access').value = settings.lan ? 'lan' : 'local'
  $('#warning').hidden = !settings.lan
  $('#folder').value = settings.folder
  $('#live').hidden = !active()
  for (const id of ['mapChoice', 'maxPlayers', 'port', 'access']) $('#' + id).disabled = active()
  $('#error').textContent = ''
  showEngine()
  dialog.showModal()
}

handle('#settings', configure)
handle('#hide', api.hide)
handle('#cancel', () => dialog.close())
handle('#dismiss', () => dialog.close())
dialog.oncancel = e => { if (installing) e.preventDefault() }
$('#access').onchange = () => { $('#warning').hidden = $('#access').value !== 'lan' }
handle('#browse', async () => {
  const folder = await api.browse()
  if (folder) $('#folder').value = folder
})
handle('#install', async () => {
  installing = true
  $('#error').textContent = ''
  showEngine()
  try { apply(await api.install()) } finally {
    installing = false
    showEngine()
  }
})
handle('#configure', async () => {
  apply(await api.save({ ...settings, name: $('#serverName').value, map: $('#mapChoice').value,
    slots: $('#maxPlayers').valueAsNumber, port: $('#port').valueAsNumber,
    lan: $('#access').value === 'lan', folder: $('#folder').value }))
  dialog.close()
}, 'submit')

handle('#toggle', async () => {
  if (active()) await api.stop()
  else if (!installed || !settings.folder) configure()
  else await api.start()
})
handle('#map', async () => {
  const map = $('#map').value
  try {
    if (active()) await api.changeMap(map)
    else apply(await api.save({ ...settings, map }))
  } catch (error) {
    render(state)
    throw error
  }
}, 'change')

for (const tab of document.querySelectorAll('nav button')) {
  tab.onclick = () => {
    document.querySelector('nav .active').classList.remove('active')
    tab.classList.add('active')
    for (const panel of document.querySelectorAll('.panel')) panel.hidden = panel.id !== tab.dataset.panel
    $('#copyLogs').hidden = $('#clear').hidden = $('#terminal').hidden
    logs.scrollTop = logs.scrollHeight
  }
}

function addRow({ map, minutes }) {
  const row = element('div')
  const choice = element('select')
  choice.ariaLabel = 'Map in rotation'
  choices(choice, map)
  const time = element('input')
  Object.assign(time, { type: 'number', min: 1, max: 180, required: true, value: minutes, ariaLabel: 'Minutes on map' })
  row.append(choice, time, element('span', 'min'))
  for (const [title, text, action] of [
    ['Move up', '↑', () => row.previousElementSibling?.before(row)],
    ['Move down', '↓', () => row.nextElementSibling?.after(row)],
    ['Remove map', '×', () => row.remove()]
  ]) {
    const button = element('button', text)
    Object.assign(button, { title, type: 'button', ariaLabel: title, onclick: action })
    row.append(button)
  }
  $('#pool').append(row)
}

handle('#add', () => {
  const used = Array.from(document.querySelectorAll('#pool select'), select => select.value)
  const map = maps.find(value => !used.includes(value))
  if (!map) return notify('All maps are already in the rotation.')
  addRow({ map, minutes: 20 })
  $('#pool').scrollTop = $('#pool').scrollHeight
})
handle('#rotation', async () => {
  const pool = Array.from($('#pool').children, row => ({
    map: row.querySelector('select').value, minutes: row.querySelector('input').valueAsNumber
  }))
  apply(await api.save({ ...settings, pool, rotate: $('#rotate').checked }))
  notify('Map rotation saved.')
}, 'submit')

async function clearLogs() {
  await api.clear()
  logs.replaceChildren()
}
handle('#clear', clearLogs)
handle('#copyLogs', async () => { await api.copy('logs'); notify('Logs copied') })
handle('#address', async () => { await api.copy('address'); notify('Server address copied') })
handle('#expand', () => {
  const expanded = $('main').classList.toggle('expanded')
  $('#expand use').setAttribute('href', expanded ? '#minimize' : '#maximize')
  $('#expand').title = $('#expand').ariaLabel = expanded ? 'Restore panel' : 'Expand panel'
})
handle('#command', async () => {
  const input = $('#command input')
  if (!input.value.trim()) return
  if (input.value.trim() === 'clear') await clearLogs()
  else await api.command(input.value)
  input.value = ''
  logs.scrollTop = logs.scrollHeight
}, 'submit')

async function init() {
  const data = await api.snapshot()
  $('#hide').hidden = !data.hasTray
  $('#hide').title = $('#hide').ariaLabel = api.mac ? 'Hide to menu bar' : 'Hide to system tray'
  maps = data.maps
  createPlugins(data.catalog)
  choices($('#map'), data.settings.map)
  choices($('#mapChoice'), data.settings.map)
  data.settings.pool.forEach(addRow)
  $('#rotate').checked = data.settings.rotate
  apply(data)
  data.logs.forEach(append)
  api.onLog(append)
  api.onState(render)
  api.onRefresh(data => {
    apply(data)
    logs.replaceChildren()
    data.logs.forEach(append)
    logs.scrollTop = logs.scrollHeight
  })
  let clock
  function updateClock() {
    clearInterval(clock)
    if (!document.hidden) {
      tick()
      clock = setInterval(tick, 1000)
    }
  }
  document.addEventListener('visibilitychange', updateClock)
  updateClock()
}
init().catch(error => notify(error.message))
