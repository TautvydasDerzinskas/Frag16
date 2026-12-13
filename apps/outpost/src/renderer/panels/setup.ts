// The first run in a browser: a plate before the app opens while the container has no game data. It downloads the
// files with SteamCMD and shows the progress, then opens the app, or skips to Settings, where the folder is.
import { $, on } from '../dom.ts'
import { notify } from '../notify.ts'
import { setupView, showSetup } from '../setup-view.ts'
import { type AppData, apply, current, currentProgress } from '../store.ts'
import { select } from '../tabs.ts'
import { downloadShare } from '../view.ts'

const api = () => window.outpost
let open = false
let downloading = false
let couldOpen = false

function close(): void {
  open = false
  $('#setup').hidden = true
  $<HTMLElement>('.app').inert = false
}

export function init(data: AppData): void {
  open = showSetup(api().web, data.gameData)
  on(
    '#setupDownload',
    'click',
    async () => {
      downloading = true
      render(current())
      try {
        apply(await api().downloadGame())
      } finally {
        downloading = false
        render(current())
      }
    },
    notify
  )
  on('#setupOpen', 'click', close, notify)
  on(
    '#setupSkip',
    'click',
    () => {
      close()
      select('settings', true)
    },
    notify
  )
}

export function render(data: AppData): void {
  const plate = $('#setup')
  plate.hidden = !open
  $<HTMLElement>('.app').inert = open
  if (!open) return
  const progress = currentProgress()
  const view = setupView(data.installed, data.gameData, data.settings.folder, progress, downloading)
  $('#setupEngine').classList.toggle('done', view.engineDone)
  $('#setupEngine .n').textContent = view.engineDone ? '✓' : '1'
  $('#setupEngineNote').textContent = view.engineNote
  $('#setupGame').classList.toggle('done', view.gameDone)
  $('#setupGame .n').textContent = view.gameDone ? '✓' : '2'
  $('#setupBar').hidden = !progress
  $('#setupBar i').style.width = (progress ? downloadShare(progress) : 0) + '%'
  $('#setupNote').textContent = view.note
  const download = $<HTMLButtonElement>('#setupDownload')
  download.hidden = !view.download
  const openButton = $<HTMLButtonElement>('#setupOpen')
  openButton.disabled = !view.canOpen
  // The files just arrived, from this page's download or another's: the way on is Open.
  if (view.canOpen && !couldOpen) openButton.focus()
  couldOpen = view.canOpen
  // Focus stays on the plate, never behind it: on its first action that can be pressed.
  if (!plate.contains(document.activeElement) || (document.activeElement as HTMLButtonElement).disabled) {
    const first = [download, openButton].find(button => !button.hidden && !button.disabled)
    ;(first ?? $<HTMLButtonElement>('#setupSkip')).focus()
  }
}
