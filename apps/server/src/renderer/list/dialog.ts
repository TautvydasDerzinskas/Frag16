// The add and edit window (design/multi-server.html, option A): the mode as three tiles, the name, the port with its
// check as the host types, the players, and for a new server where its rules, bots and maps start from. A running
// server keeps its mode, port and players until it stops. Then the check before a server is deleted.
import { type GameMode, isGameMode } from '../../shared/modes.ts'
import type { FleetServer, ServerDraft } from '../../shared/types.ts'
import { $, $$, element, errorMessage } from '../dom.ts'
import { notify } from '../notify.ts'
import { isActive, isBusy } from '../view.ts'
import { fleetApi } from './api.ts'
import { current, type ListData, server as serverNow, setFleet } from './store.ts'
import { addBlock, editLock, modeName, newDraft, portCheck, sources } from './view.ts'

/** What the window is doing: adding a server (perhaps a copy of one), or editing one. */
type Task = { kind: 'add'; from?: FleetServer } | { kind: 'edit'; id: number }

let task: Task | undefined
/** The host typed a name: picking another mode leaves it. */
let named = false
let saving = false

const dialog = () => $<HTMLDialogElement>('#serverDialog')
const field = <T extends HTMLElement = HTMLInputElement>(id: string) => $<T>('#' + id)
const modeInputs = () => $$<HTMLInputElement>('#modes input[name="mode"]')

function chosenMode(): GameMode {
  const value = modeInputs().find(input => input.checked)?.value
  return isGameMode(value) ? value : 'classic'
}

function chooseMode(mode: GameMode): void {
  for (const input of modeInputs()) input.checked = input.value === mode
}

/** The server being edited, as it is now. */
const editing = (): FleetServer | undefined => (task?.kind === 'edit' ? serverNow(task.id) : undefined)

function draft(): ServerDraft {
  return {
    name: field('serverName').value.trim(),
    mode: chosenMode(),
    port: field('serverPort').valueAsNumber,
    slots: field('serverSlots').valueAsNumber
  }
}

function showError(message?: string): void {
  const node = field('serverError')
  node.hidden = !message
  node.textContent = message ?? ''
}

/** The Start from choices for the chosen mode, keeping the host's pick while it's still there. */
function fillSources(data: ListData): void {
  const select = field<HTMLSelectElement>('serverFrom')
  const kept = select.value
  select.replaceChildren(
    ...sources(chosenMode(), data.fleet.servers).map(({ value, label }) => {
      const option = element('option', label)
      option.value = value
      return option
    })
  )
  select.value = [...select.options].some(option => option.value === kept) ? kept : ''
}

/** The port's check, the offer of a free one, and whether the window can be sent: run as the host types and as the
 * other servers change. */
function check(data: ListData): void {
  const server = editing()
  const result = portCheck(field('serverPort').valueAsNumber, data.fleet, server)
  const note = field('portCheck')
  note.dataset.tone = result.tone
  note.textContent = result.text
  // A running server's lock is said once, under the fields.
  note.hidden = result.tone === 'lock'
  field('serverPort').setAttribute('aria-invalid', String(result.tone === 'bad'))
  const fix = field<HTMLButtonElement>('usePort')
  fix.hidden = result.fix === undefined
  if (result.fix !== undefined) {
    fix.textContent = `Use ${result.fix}`
    fix.dataset.port = String(result.fix)
  }

  const locked = !!server && isActive(server.status)
  for (const input of modeInputs()) input.disabled = locked
  field('serverPort').toggleAttribute('readonly', locked)
  field('serverSlots').toggleAttribute('readonly', locked)
  const lock = field('serverLocked')
  lock.hidden = !locked
  lock.textContent = (server && editLock(server)) ?? ''

  const blocked = task?.kind === 'add' ? addBlock(data.fleet) : undefined
  if (blocked) showError(blocked)
  const busy = !!server && isBusy(server.status)
  field<HTMLButtonElement>('serverSubmit').disabled = saving || busy || result.tone === 'bad' || !!blocked
}

function show(next: Task, values: ServerDraft): void {
  task = next
  named = next.kind === 'edit' || !!next.from
  saving = false
  const adding = next.kind === 'add'
  const title = adding ? (next.from ? `Duplicate ${next.from.name}` : 'Add a server') : `Edit ${values.name}`
  $('#serverDialogTitle').textContent = title
  $('#serverDialogIcon').setAttribute('href', adding ? (next.from ? '#i-dup' : '#i-plus') : '#i-pen')
  field('serverName').value = values.name
  chooseMode(values.mode)
  field('serverPort').value = String(values.port)
  field('serverSlots').value = String(values.slots)
  field('fromLabel').hidden = !adding
  field('serverFrom').hidden = !adding
  const data = current()
  fillSources(data)
  if (adding && next.from) field<HTMLSelectElement>('serverFrom').value = String(next.from.id)
  $('#serverSubmit').textContent = adding ? 'Add server' : 'Save'
  $('#serverDialogNote').textContent = adding
    ? 'It starts stopped. Open it for maps, plugins and admins.'
    : 'Maps, plugins and admins are on its own page.'
  showError()
  check(data)
  dialog().showModal()
  field('serverName').focus()
}

export function openAdd(from?: FleetServer): void {
  show({ kind: 'add', from }, newDraft(current().fleet, from))
}

export function openEdit(server: FleetServer): void {
  const { name, mode, port, slots } = server
  show({ kind: 'edit', id: server.id }, { name, mode, port, slots })
}

async function submit(): Promise<void> {
  if (!task || saving) return
  const values = draft()
  saving = true
  check(current())
  try {
    if (task.kind === 'add') {
      const from = field<HTMLSelectElement>('serverFrom').value
      setFleet(await fleetApi.add({ ...values, from: from ? Number(from) : null }))
      notify(`${values.name} added`)
    } else {
      setFleet(await fleetApi.edit({ ...values, id: task.id }))
      notify(`${values.name} saved`)
    }
    task = undefined
    dialog().close()
  } catch (error) {
    showError(errorMessage(error))
  } finally {
    saving = false
    if (task) check(current())
  }
}

/** The check before a server goes, with its folder. */
export function confirmDelete(server: FleetServer): void {
  const box = $<HTMLDialogElement>('#deleteDialog')
  box.dataset.id = String(server.id)
  $('#deleteTitle').textContent = `Delete ${server.name}?`
  $('#deleteText').textContent =
    `${server.name} and its folder on the data volume go, and port ${server.port} is free again.`
  box.returnValue = ''
  box.showModal()
}

async function remove(id: number): Promise<void> {
  const name = serverNow(id)?.name ?? 'The server'
  try {
    setFleet(await fleetApi.remove(id))
    notify(`${name} deleted`)
  } catch (error) {
    notify(errorMessage(error))
  }
}

export function init(): void {
  const node = dialog()
  $('#serverForm').addEventListener('submit', event => {
    event.preventDefault()
    void submit()
  })
  for (const id of ['#serverDialogClose', '#serverCancel']) $(id).addEventListener('click', () => node.close())
  node.addEventListener('close', () => {
    task = undefined
  })
  field('serverPort').addEventListener('input', () => check(current()))
  field('usePort').addEventListener('click', () => {
    field('serverPort').value = field('usePort').dataset.port ?? ''
    check(current())
    field('serverPort').focus()
  })
  field('serverName').addEventListener('input', () => {
    named = true
  })
  for (const input of modeInputs())
    input.addEventListener('change', () => {
      const data = current()
      // A name the host didn't type follows the mode: "Frag16 War3FT" for a War3FT server.
      if (!named) field('serverName').value = modeName(chosenMode(), data.fleet.servers)
      fillSources(data)
    })

  const confirm = $<HTMLDialogElement>('#deleteDialog')
  confirm.addEventListener('close', () => {
    if (confirm.returnValue === 'delete') void remove(Number(confirm.dataset.id))
  })
}

/** Keeps an open window in step with the list: another server's port taken or freed, this one started or gone. */
export function render(data: ListData): void {
  if (!task || !dialog().open) return
  if (task.kind === 'edit' && !editing()) {
    dialog().close()
    notify('That server is gone.')
    return
  }
  fillSources(data)
  check(data)
}
