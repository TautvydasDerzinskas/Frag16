// What the version check and What's new say (design/server-updates.html, option C): the version line,
// the Updates drawer's card and how to update on this install, and each release's line. Pure, so it's tested
// without a window; panels/updates.ts puts it on the page.
import {
  NOTE_KINDS,
  type NoteKind,
  type ReleaseNote,
  releaseVersion,
  type ShownRelease
} from '../../../../packages/protocol/src/releases.ts'
import type { Updates } from '../shared/types.ts'

/** A lamp's colour: green up to date, amber an update or a check under way, grey for no answer or no version. */
export type Tone = 'good' | 'warn' | 'busy' | 'dim'

/** How a Docker host updates: the new image, then the container started again from it. */
export const DOCKER_UPDATE = 'docker compose pull && docker compose up -d'
export const DOCKER_IMAGE = 'ghcr.io/tautvydasderzinskas/frag16-server'

const WORDS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine']

/** "2 minutes ago", "3 days ago": how long ago `then` was. */
export function ago(then: number, now: number): string {
  const minutes = Math.floor(Math.max(0, now - then) / 60_000)
  const count = (n: number, unit: string) =>
    `${n === 1 ? (unit === 'hour' ? 'an' : 'a') : n} ${unit}${n === 1 ? '' : 's'} ago`
  if (minutes < 1) return 'just now'
  if (minutes < 60) return count(minutes, 'minute')
  if (minutes < 60 * 24) return count(Math.floor(minutes / 60), 'hour')
  return count(Math.floor(minutes / (60 * 24)), 'day')
}

/** "13 Dec 2026", in UTC, as GitHub dates its releases. */
export const dateLabel = (ms: number): string =>
  new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

/** The version line in the app's or container's settings window. */
export function cellView({ status, running, latest }: Updates): { text: string; tone: Tone } {
  const own = `Frag16 ${releaseVersion(running) ?? running}`
  switch (status) {
    case 'checking':
      return { text: 'Checking for updates…', tone: 'busy' }
    case 'current':
      return { text: `${own} · Up to date`, tone: 'good' }
    case 'available':
      return { text: `${latest} is out · Update`, tone: 'warn' }
    case 'unreachable':
      return { text: `${own} · Couldn't check`, tone: 'dim' }
    case 'development':
      return { text: `${own} · Local build`, tone: 'dim' }
  }
}

/** The bell's name for screen readers and its tooltip. */
export const bellLabel = (unread: number): string =>
  unread ? `Updates and what's new, ${unread} new` : "Updates and what's new"

/** The card at the top of the drawer: the check's answer, in a line and a sentence. */
export function cardView(
  { status, running, latest, behind, checkedAt }: Updates,
  now: number
): { tone: Tone; title: string; text: string; last: string | null } {
  const own = releaseVersion(running) ?? running
  switch (status) {
    case 'checking':
      return { tone: 'busy', title: 'Checking for updates…', text: 'Asking GitHub for the newest release.', last: null }
    case 'current':
      return {
        tone: 'good',
        title: 'Up to date',
        text: `${latest} is the newest release.${checkedAt ? ` Checked ${ago(checkedAt, now)}.` : ''}`,
        last: null
      }
    case 'available': {
      const count = behind === 1 ? 'One release' : `${WORDS[behind - 1] ?? behind} releases`
      return {
        tone: 'warn',
        title: `${latest} is out`,
        text: `${count} newer than ${own}, the one this server runs.`,
        last: null
      }
    }
    case 'unreachable':
      return {
        tone: 'dim',
        title: "Couldn't check for updates",
        text: "This server can't reach GitHub: it may be offline, or on a LAN without internet. It tries again every 6 hours.",
        last: checkedAt ? `Last checked ${ago(checkedAt, now)}` : 'Not checked yet'
      }
    case 'development':
      return {
        tone: 'dim',
        title: 'A local build',
        text: `This build (${running}) isn't a release, so there's no version to compare.${latest ? ` The newest release is ${latest}.` : ''}`,
        last: null
      }
  }
}

/** What a host does to update: Docker's commands, or the desktop app's installer and its steps. */
export type HowTo =
  | { install: 'docker'; text: string; command: string; note: string }
  | { install: 'desktop'; label: string; url: string; steps: string }

const KEPT = "The server's settings, engine and admins stay."

/** The steps after the download, for each system the desktop app comes for. */
const STEPS: Readonly<Record<string, string>> = {
  macOS: `Quit Frag16 Server, which stops the server, then open the download and drag the app into Applications to replace this one. It isn't notarized, so the first time, right-click it and choose Open. ${KEPT}`,
  Windows: `Quit Frag16 Server, which stops the server, then run the installer: it replaces this version. ${KEPT}`,
  Linux: `Quit Frag16 Server, which stops the server, then put the new AppImage in place of this one and make it executable (chmod +x). ${KEPT}`
}

/** How to update this install, while an update is out. */
export function howTo({ status, install, latest, download }: Updates): HowTo | null {
  if (status !== 'available' || !latest) return null
  if (install === 'docker')
    return {
      install,
      text: 'Pull the new image and start the container again. Settings, the engine and the game data stay in the volume.',
      command: DOCKER_UPDATE,
      note: `Started it with docker run? Pull ${DOCKER_IMAGE}, remove the container, and run it again with the same command.`
    }
  if (!download) return null
  const steps = download.system ? STEPS[download.system] : undefined
  return download.system && steps
    ? { install, label: `Download ${latest} for ${download.system}`, url: download.url, steps }
    : {
        install,
        label: `Get ${latest} on GitHub`,
        url: download.url,
        steps: `Download this system's installer from the release's page, quit Frag16 Server and install it over this one. ${KEPT}`
      }
}

/** A release's mark in the list: new to its host, new and not installed yet, or the one this server runs. */
export type ReleaseTag = { kind: 'new' | 'update' | 'yours'; text: string }

/**
 * `fresh` holds the releases that were unseen when the drawer opened: opening it marks them seen, but they keep
 * their mark until it closes.
 */
export function releaseTag(
  { release, installed }: ShownRelease,
  running: string,
  fresh: ReadonlySet<string>
): ReleaseTag | null {
  if (fresh.has(release.version))
    return installed ? { kind: 'new', text: 'NEW' } : { kind: 'update', text: 'UPDATE TO GET IT' }
  return release.version === releaseVersion(running) ? { kind: 'yours', text: 'YOURS' } : null
}

/** The note's kind, on its tag. */
export const KIND_LABEL: Readonly<Record<NoteKind, string>> = {
  breaking: 'Breaking',
  feature: 'New',
  performance: 'Faster',
  fix: 'Fix',
  revert: 'Revert'
}

/** A release's notes, breaking changes first, then features, speed-ups, fixes and reverts, each in its own order. */
export const sortedNotes = (notes: readonly ReleaseNote[]): ReleaseNote[] =>
  [...notes].sort((a, b) => NOTE_KINDS.indexOf(a.kind) - NOTE_KINDS.indexOf(b.kind))

/** The line under the card, over the releases. */
export const newLabel = (fresh: number): string => (fresh ? `${fresh} new` : 'Nothing new')
