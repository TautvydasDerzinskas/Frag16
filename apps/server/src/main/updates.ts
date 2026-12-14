// Frag16 Server's version check: it asks GitHub for the newest releases at start and every 6 hours, keeps the last
// answer and the newest release its host has seen in updates.json beside the settings, and tells the window whether
// an update is out and what's new. A server offline or on a LAN gets no answer, which is "couldn't check", and still
// shows the notes it read before. The window never reaches GitHub itself.
import fs from 'node:fs'
import { askGitHub } from '../../../../packages/protocol/src/githubReleases.ts'
import {
  checkForUpdate,
  downloadFor,
  firstSeen,
  type Installers,
  markSeen,
  newestFirst,
  parseRelease,
  type Release,
  releaseVersion,
  whatsNew
} from '../../../../packages/protocol/src/releases.ts'
import type { Install, Updates } from '../shared/types.ts'

/** How often it asks: well under GitHub's 60 requests an hour for each address that doesn't sign in. */
export const CHECK_HOURS = 6
/** A "Check now" asks GitHub at most this often, in milliseconds. */
export const RECHECK = 60_000

/** Frag16 Server's installers on every release (package.json's artifactName), by system. */
const INSTALLERS: Installers = {
  'darwin-arm64': { name: 'frag16-server-macos-arm64.dmg', system: 'macOS' },
  'win32-x64': { name: 'frag16-server-windows-x64.exe', system: 'Windows' },
  'linux-x64': { name: 'frag16-server-linux-x64.AppImage', system: 'Linux' }
}

/** What updates.json keeps: the newest release seen, and GitHub's last answer. */
export type Stored = {
  /** The newest release its host has been shown. */
  seen: string | null
  /** When GitHub last answered, in milliseconds. */
  checkedAt: number | null
  /** GitHub's tag for that answer, so asking again costs nothing when nothing changed. */
  etag: string | null
  releases: Release[]
}

const empty = (): Stored => ({ seen: null, checkedAt: null, etag: null, releases: [] })

/** updates.json as read back, keeping whatever of it is sound. */
export function parseStored(data: unknown): Stored {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return empty()
  const { seen, checkedAt, etag, releases } = data as Record<string, unknown>
  return {
    seen: typeof seen === 'string' ? releaseVersion(seen) : null,
    checkedAt: typeof checkedAt === 'number' && Number.isFinite(checkedAt) ? checkedAt : null,
    etag: typeof etag === 'string' && etag.length <= 200 ? etag : null,
    releases: Array.isArray(releases) ? newestFirst(releases.flatMap(release => parseRelease(release) ?? [])) : []
  }
}

function read(file: string): Stored {
  try {
    return parseStored(JSON.parse(fs.readFileSync(file, 'utf8')))
  } catch {
    return empty()
  }
}

function write(file: string, stored: Stored): void {
  fs.writeFileSync(file + '.tmp', JSON.stringify(stored, null, 2), { mode: 0o600 })
  fs.renameSync(file + '.tmp', file)
}

export type UpdatesHost = {
  /** updates.json. */
  file: string
  /** This app's version. */
  version: string
  install: Install
  /** GitHub's releases for Frag16 Server; undefined asks nothing (the unit tests). */
  url?: string
  platform?: string
  arch?: string
  fetcher?: typeof fetch
  now?: () => number
  /** Called when what the window shows may have changed. */
  changed: () => void
}

/** The version check: what createUpdates returns. */
export type UpdateCheck = ReturnType<typeof createUpdates>

export function createUpdates(host: UpdatesHost) {
  const now = host.now ?? Date.now
  let stored = read(host.file)
  let checking = false
  /** The last check got no answer. */
  let failed = false
  let asked = 0
  let timer: ReturnType<typeof setInterval> | undefined

  const save = () => {
    try {
      write(host.file, stored)
    } catch {
      // A read-only folder only means asking again next time.
    }
  }
  // A new install starts remembering at its own version (or, for a local build, at the newest release once known).
  const start = (): boolean => {
    const seen = stored.seen ?? firstSeen(host.version, stored.releases.length ? stored.releases : null)
    if (seen === stored.seen) return false
    stored = { ...stored, seen }
    return true
  }
  if (start()) save()

  async function check(): Promise<void> {
    if (!host.url || checking) return
    checking = true
    asked = now()
    host.changed()
    const answer = await askGitHub(host.url, {
      // GitHub turns away requests without one.
      userAgent: `Frag16-Server/${host.version.slice(0, 32)}`,
      etag: stored.releases.length ? stored.etag : null,
      fetcher: host.fetcher
    })
    checking = false
    failed = answer.kind === 'failed'
    if (answer.kind === 'releases')
      stored = { ...stored, releases: answer.releases, etag: answer.etag, checkedAt: now() }
    else if (answer.kind === 'unchanged') stored = { ...stored, checkedAt: now() }
    start()
    save()
    host.changed()
  }

  function view(): Updates {
    const { releases } = stored
    const result = checkForUpdate(host.version, failed || !host.url ? null : releases)
    const status =
      result.status === 'unknown' && result.reason === 'development'
        ? 'development'
        : checking || (host.url && !asked)
          ? 'checking'
          : result.status === 'unknown'
            ? 'unreachable'
            : result.status
    const shown = whatsNew(releases, host.version, stored.seen)
    const newest = releases[0]
    return {
      running: host.version,
      install: host.install,
      status,
      latest: newest?.version ?? null,
      behind: result.status === 'available' ? result.behind : 0,
      checkedAt: stored.checkedAt,
      download:
        host.install === 'desktop' && newest
          ? downloadFor(newest, host.platform ?? process.platform, host.arch ?? process.arch, INSTALLERS)
          : null,
      releases: shown.releases,
      unread: shown.unread
    }
  }

  return {
    view,
    /** Checks now and every CHECK_HOURS after. */
    start: () => {
      void check()
      timer = setInterval(() => void check(), CHECK_HOURS * 60 * 60 * 1000)
      timer.unref?.()
    },
    stop: () => clearInterval(timer),
    /** "Check now": asks GitHub unless it was asked in the last minute, then says what it knows. */
    check: async (): Promise<Updates> => {
      if (now() - asked >= RECHECK) await check()
      return view()
    },
    /** The host opened What's new: the newest release is seen. */
    seen: (): Updates => {
      const seen = markSeen(stored.releases, stored.seen)
      if (seen !== stored.seen) {
        stored = { ...stored, seen }
        save()
        host.changed()
      }
      return view()
    }
  }
}
