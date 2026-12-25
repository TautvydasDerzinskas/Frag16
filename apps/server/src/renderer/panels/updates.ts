// The version check and What's new: the Updates page of the app's or container's settings, which the bell opens.
// The main process asks GitHub (main/updates.ts); this only shows its answer, and tells it when the notes were read.
// The desktop app and the Docker page both have it, each with its own source of the answer.
import { RELEASES_PAGE, type ShownRelease } from '../../../../../packages/protocol/src/releases.ts'
import type { Updates } from '../../shared/types.ts'
import { $, copyText, element, errorMessage, icon } from '../dom.ts'
import { notify } from '../notify.ts'
import {
  bellLabel,
  cardView,
  cellView,
  dateLabel,
  howTo,
  KIND_LABEL,
  newLabel,
  releaseTag,
  sortedNotes
} from '../updates-view.ts'
import type { PagedWindow } from '../windows.ts'

/** Where the page gets the version check's answer, and how it asks for a new one. */
export type UpdatesSource = {
  /** The answer the page has now. */
  updates(): Updates
  /** "Check now". */
  check(): Promise<Updates>
  /** The host read the notes. */
  seen(): Promise<Updates>
  /** Takes the answer to one of the calls above. */
  set(updates: Updates): void
}

let source: UpdatesSource | undefined
const answers = (): UpdatesSource => {
  if (!source) throw Error('The updates page has no source yet.')
  return source
}
/** The releases that were unseen when the page opened: they keep their mark until the window closes. */
const fresh = new Set<string>()
let marking = false
/** What the page last showed, so a snapshot with the same answer doesn't rebuild it. */
let shown = ''

let settings: PagedWindow | undefined
const isOpen = () => settings?.page() === 'updates'

/** Runs a button's action, with any failure in the toast. */
const act = (action: () => Promise<unknown> | unknown) => () =>
  void Promise.resolve()
    .then(action)
    .catch(error => notify(errorMessage(error)))

function link(href: string, text: string, className: string): HTMLAnchorElement {
  const anchor = element('a', text, className)
  anchor.href = href
  // The desktop app opens these in the browser (main.ts); the page in a browser, in a new tab.
  anchor.target = '_blank'
  anchor.rel = 'noreferrer'
  return anchor
}

function button(text: string, iconId: string, key: string, action: () => Promise<unknown> | unknown) {
  const node = element('button', undefined, 'btn sm')
  node.type = 'button'
  node.dataset.key = key
  node.append(icon(iconId), text)
  node.addEventListener('click', act(action))
  return node
}

const checkNow = async () => answers().set(await answers().check())

/** The card: the check's answer, and this install's steps while an update is out. */
function card(updates: Updates): HTMLElement[] {
  const view = cardView(updates, Date.now())
  const line = element('p', undefined, 'st')
  line.append(element('i', undefined, 'lp'), element('b', view.title))
  const nodes: HTMLElement[] = [line, element('p', view.text)]
  const how = howTo(updates)
  if (updates.status === 'checking') {
    const bar = element('span', undefined, 'seg8')
    bar.append(element('i'))
    nodes.push(bar)
  } else if (how?.install === 'docker') {
    const box = element('div', undefined, 'how')
    const command = element('div', undefined, 'cmd')
    command.append(
      element('code', how.command),
      button('Copy', 'i-copy', 'copy', async () => {
        await copyText(how.command)
        notify('Command copied')
      })
    )
    box.append(element('p', how.text), command, element('p', how.note, 'small'))
    nodes.push(box)
  } else if (how) {
    const box = element('div', undefined, 'how')
    const download = link(how.url, how.label, 'btn primary lg')
    download.prepend(icon('i-down'))
    box.append(download, element('p', how.steps))
    nodes.push(box)
  } else {
    const row = element('div', undefined, 'row')
    row.append(button(updates.status === 'unreachable' ? 'Try again' : 'Check now', 'i-refresh', 'check', checkNow))
    if (view.last) row.append(element('span', view.last, 'muted'))
    nodes.push(row)
  }
  return nodes
}

/** One release: its line, and its notes when open. The ones new to its host and the newest start open. */
function release(item: ShownRelease, running: string, open: boolean): HTMLDetailsElement {
  const {
    release: { version, publishedAt, title, notes, url }
  } = item
  const details = element('details', undefined, 'rel')
  details.dataset.version = version
  details.open = open
  const tag = releaseTag(item, running, fresh)
  if (tag && tag.kind !== 'yours') details.classList.add('unseen')
  const summary = element('summary')
  summary.append(element('b', version, 'v'), element('span', dateLabel(publishedAt), 'muted'))
  if (tag) summary.append(element('i', tag.text, `t ${tag.kind}`))
  details.append(summary)
  if (title) details.append(element('h4', title))
  if (notes.length) {
    const list = element('ul', undefined, 'notes')
    for (const note of sortedNotes(notes)) {
      const words = element('span')
      if (note.scope) words.append(element('span', `${note.scope} · `, 'sc'))
      words.append(note.text)
      const item = element('li')
      item.append(element('i', KIND_LABEL[note.kind], `k ${note.kind}`), words)
      list.append(item)
    }
    details.append(list)
  } else {
    details.append(element('p', 'No notes for this release.', 'muted'))
  }
  const page = link(url, `${version} on GitHub`, 'lnk')
  page.append(icon('i-ext'))
  details.append(page)
  return details
}

/** Fills the page, keeping the releases the host opened or closed, and the focus on a rebuilt button. */
function fill(updates: Updates): void {
  const key = JSON.stringify([updates, [...fresh]])
  if (key === shown) return
  shown = key
  const box = $('#updateCard')
  const focused = box.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined
  box.dataset.tone = cardView(updates, Date.now()).tone
  box.replaceChildren(...card(updates))
  if (focused) (box.querySelector<HTMLElement>(`[data-key="${focused}"]`) ?? $('#updates')).focus()

  const list = $('#releaseList')
  const before = new Map(
    [...list.querySelectorAll<HTMLDetailsElement>('details')].map(node => [node.dataset.version, node.open])
  )
  $('#newCount').textContent = newLabel(fresh.size)
  list.replaceChildren(
    ...updates.releases.map((item, index) =>
      release(
        item,
        updates.running,
        before.get(item.release.version) ?? (fresh.has(item.release.version) || index === 0)
      )
    )
  )
  if (!updates.releases.length)
    list.append(element('p', "Release notes come with GitHub's first answer.", 'muted empty'))
}

/**
 * Keeps the unseen releases marked until the window closes (at once, before anything is awaited), and tells the main
 * process they were read, one call at a time.
 */
async function markSeen(updates: Updates): Promise<void> {
  for (const { release, unseen } of updates.releases) if (unseen) fresh.add(release.version)
  if (!updates.unread || marking) return
  marking = true
  try {
    answers().set(await answers().seen())
  } finally {
    marking = false
  }
}

export function init(updates: UpdatesSource, window: PagedWindow): void {
  source = updates
  settings = window
  $('#bell').addEventListener('click', () => window.open('updates'))
  window.onPage(page => {
    if (page !== 'updates') return
    fresh.clear()
    const answer = answers().updates()
    void markSeen(answer).catch(error => notify(errorMessage(error)))
    shown = ''
    fill(answer)
  })
  window.onClose(() => fresh.clear())
  $<HTMLAnchorElement>('#allReleases').href = RELEASES_PAGE
}

export function render({ updates }: { updates: Updates }): void {
  const bell = $('#bell')
  bell.classList.toggle('on', updates.unread > 0)
  bell.classList.toggle('update', updates.status === 'available')
  bell.setAttribute('aria-label', bellLabel(updates.unread))
  bell.title = bellLabel(updates.unread)
  $('#versionLine').textContent = cellView(updates).text

  if (!isOpen()) return
  // A check that finds a release while the notes are open: it's read as well.
  if (updates.unread) void markSeen(updates).catch(error => notify(errorMessage(error)))
  fill(updates)
}
