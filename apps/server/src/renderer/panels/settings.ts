// The Settings tab: General (name, starting map, slots, network, port, engine and game data folder), Game rules
// and Bots, each a section of one form saved together.
import { $, $$, errorMessage, on } from '../dom.ts'
import type { Bots, Rules, Settings } from '../../shared/types.ts'
import { saveForm, settle, withEdits } from '../forms.ts'
import { renderPack } from '../map-pack-view.ts'
import { notify } from '../notify.ts'
import { engineView, savingNote } from '../settings-view.ts'
import { type AppData, apply, current, currentProgress } from '../store.ts'
import { onSelect } from '../tabs.ts'
import { accessNote, accessOf, downloadLabel, isActive, isBusy, networkOf } from '../view.ts'
import * as game from './game.ts'
import { initSections } from './sections.ts'
import { fillMaps } from '../map-select.ts'
import { modeOf } from '../../shared/modes.ts'

const api = () => window.frag16
const code = (text: string) => Object.assign(document.createElement('code'), { textContent: text })
const input = (id: string) => $<HTMLInputElement>('#' + id)
const choice = (id: string) => $<HTMLSelectElement>('#' + id)
const startup = ['mapChoice', 'maxPlayers', 'port', 'access'] as const
/** Each form field and the settings it edits. */
const fields: Record<string, (keyof Settings)[]> = {
  serverName: ['name'],
  mapChoice: ['map'],
  maxPlayers: ['slots'],
  port: ['port'],
  access: ['lan', 'listed'],
  folder: ['folder']
}
/** The host's edits so far, so a save that finishes late doesn't refill over newer ones. */
let edits = 0
/**
 * Settings the host changed since the form was filled, with the edit count of each one's last change. Only these
 * are saved, so a change made in another tab stays.
 */
const edited = new Map<keyof Settings, number>()
/** The download running from this tab, if any. */
let downloading: 'engine' | 'bots' | 'game' | undefined
/** The Game rules and Bots sections' values: saved ones, or the host's unsaved changes once edited. */
let rules: Rules
let bots: Bots

function showError(message = ''): void {
  const box = $('#error')
  box.textContent = message
  box.hidden = !message
}

/** Puts the saved settings in the form. With `keep`, fields the host edited keep their unsaved values. */
function fill(keep = false): void {
  const { settings, maps } = current()
  if (!keep) edited.clear()
  // A game mode change changes the maps on offer: an edited map the server no longer offers gives way to the saved one.
  const mapChoice = choice('mapChoice')
  const chosen = mapChoice.value
  if (fillMaps(mapChoice, maps, modeOf(settings)) && mapChoice.value !== chosen) edited.delete('map')
  const set = (key: keyof Settings, write: () => void) => {
    if (!edited.has(key)) write()
  }
  set('name', () => {
    input('serverName').value = settings.name
  })
  set('map', () => {
    mapChoice.value = settings.map
  })
  set('slots', () => {
    input('maxPlayers').value = String(settings.slots)
  })
  set('port', () => {
    input('port').value = String(settings.port)
  })
  set('lan', () => {
    choice('access').value = accessOf(settings)
  })
  set('folder', () => {
    input('folder').value = settings.folder
  })
  set('rules', () => {
    rules = settings.rules
  })
  set('bots', () => {
    bots = settings.bots
  })
  showNote()
}

/** The note under the Network choice, for the choice and port in the form. */
function showNote(): void {
  const note = accessNote(
    choice('access').value,
    input('port').valueAsNumber || current().settings.port,
    current().servicePort
  )
  $('#warning').textContent = note ?? ''
  $('#warning').hidden = !note
}

/** The slots the form holds, while it holds a valid number, for the bot slot strip. */
function slots(): number {
  const value = input('maxPlayers').valueAsNumber
  return Number.isInteger(value) && value >= 2 && value <= 32 ? value : current().settings.slots
}

const drawGame = (data: AppData) => game.render(data, { rules, bots, slots: slots() }, downloading === 'bots')

/** Takes a change from the Game rules or Bots section into the draft. */
function change(patch: game.Change): void {
  edits++
  if (patch.rules) {
    rules = { ...rules, ...patch.rules }
    edited.set('rules', edits)
  }
  if (patch.bots) {
    bots = { ...bots, ...patch.bots }
    edited.set('bots', edits)
  }
  drawGame(current())
}

/** Runs a download from the main process, showing it on this tab while it runs. */
async function download(
  kind: 'engine' | 'bots' | 'game',
  task: () => Promise<Parameters<typeof apply>[0]>
): Promise<void> {
  downloading = kind
  render(current())
  try {
    apply(await task())
  } finally {
    downloading = undefined
    render(current())
  }
}

function guard<T>(task: () => Promise<T>): () => Promise<T | undefined> {
  return async () => {
    showError()
    try {
      return await task()
    } catch (error) {
      showError(errorMessage(error))
      return undefined
    }
  }
}

export function init(): void {
  if (api().web) {
    $('#folderHint').replaceChildren(
      'The container keeps its game data here. Mount a folder that holds ',
      code('cstrike'),
      ' and ',
      code('valve'),
      ' at this path.'
    )
  }
  initSections()
  game.init(change)
  fill()
  $('#settings').addEventListener('input', event => {
    // Settings › Admins's fields belong to a form of their own.
    if ((event.target as HTMLInputElement).form?.id !== 'settings') return
    const keys = fields[(event.target as Element).id] ?? []
    edits++
    for (const key of keys) edited.set(key, edits)
    if (keys.includes('slots')) drawGame(current())
    if (keys.includes('lan') || keys.includes('port')) showNote()
  })
  on(
    '#browse',
    'click',
    guard(async () => {
      const folder = await api().browse()
      if (folder) {
        input('folder').value = folder
        edits++
        edited.set('folder', edits)
      }
    }),
    notify
  )
  on(
    '#install',
    'click',
    guard(() => download('engine', () => (current().installed ? api().updateEngine() : api().install()))),
    notify
  )
  on(
    '#installBots',
    'click',
    guard(() => download('bots', () => api().installBots())),
    notify
  )
  on(
    '#refreshMaps',
    'click',
    async () => {
      apply(await api().refreshMaps())
      notify('Map pack refreshed.')
    },
    notify
  )
  on(
    '#downloadGame',
    'click',
    guard(() => download('game', () => api().downloadGame())),
    notify
  )
  on(
    '#revert',
    'click',
    () => {
      fill()
      drawGame(current())
      showError()
    },
    notify
  )
  on(
    '#settings',
    'submit',
    guard(async () => {
      const saved = current().settings
      const submitted = new Map(edited)
      const settings = withEdits(
        saved,
        {
          ...saved,
          name: input('serverName').value,
          map: choice('mapChoice').value,
          slots: input('maxPlayers').valueAsNumber,
          port: input('port').valueAsNumber,
          ...networkOf(choice('access').value),
          folder: input('folder').value,
          rules,
          bots
        },
        submitted.keys()
      )
      // The fields stay usable while it saves; edits made meanwhile stay in the form, still unsaved. The fields this
      // save stored are no longer edits, so a later change from another tab shows in them again.
      if (
        !(await saveForm(
          async () => apply(await api().save(settings)),
          () => edits,
          () => fill()
        ))
      ) {
        settle(edited, submitted)
        fill(true)
      }
      notify('Settings saved.')
    }),
    notify
  )
  onSelect(panel => {
    if (panel === 'settings') fill(true)
  })
}

export function render(data: AppData): void {
  renderPack(data.mapPack)
  const active = isActive(data.state.status)
  const installing = downloading === 'engine'
  fill(true)
  for (const id of startup) $<HTMLInputElement | HTMLSelectElement>('#' + id).disabled = active || installing
  $('#live').hidden = !active
  const engine = engineView(data, { active, downloading: installing, other: !!downloading })
  $('#engineState').textContent = engine.text
  $<HTMLButtonElement>('#browse').disabled = active || installing
  for (const button of $$<HTMLButtonElement>('#settings .actions button')) button.disabled = !!downloading
  if (isBusy(data.state.status)) $<HTMLButtonElement>('#save').disabled = true
  const install = $<HTMLButtonElement>('#install')
  install.hidden = !engine.button
  install.textContent = engine.button?.label ?? ''
  install.disabled = engine.button?.disabled ?? true
  install.classList.toggle('primary', data.engineOutdated && !installing)
  const progress = currentProgress()
  const steam = $<HTMLButtonElement>('#downloadGame')
  steam.hidden = !data.gameData.steam || data.gameData.found
  steam.disabled = !!downloading || !!progress || active
  $('#downloadGame span').textContent = progress ? downloadLabel(progress) : 'Download from Steam'
  $('#savingNote').textContent = savingNote(data.state.status)
  drawGame(data)
}
