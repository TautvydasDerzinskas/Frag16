// Why the player's last match ended, which the play page leaves in the tab's session storage as it comes back to the
// list of servers or a server's page (a kick, a server that stopped answering). The play page's side is
// apps/play/src/page/back.ts; this side has no dependencies, so it keeps its own copy of the key.

/** Where in the tab's session storage the play page leaves why the last match ended. */
export const LEFT_KEY = 'frag16.play.left'

/** How long the toast stays: a player coming back from a match is looking for it, so longer than other toasts. */
export const LEFT_TOAST_MS = 9000

/** The toast's text for the note the play page left, taking it so it shows once. Null when there is none. */
export function takeLeftNote(storage: Pick<Storage, 'getItem' | 'removeItem'> | null): string | null {
  let raw: string | null
  try {
    raw = storage?.getItem(LEFT_KEY) ?? null
    if (raw !== null) storage?.removeItem(LEFT_KEY)
  } catch {
    return null
  }
  if (!raw) return null
  let note: unknown
  try {
    note = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof note !== 'object' || note === null) return null
  const { server, reason } = note as Record<string, unknown>
  if (typeof server !== 'string' || typeof reason !== 'string' || !server.trim() || !reason.trim()) return null
  return `Left ${server.trim()}. ${reason.trim()}`
}

/** The tab's session storage, or null where the browser refuses it (some private windows throw on access). */
export function tabStorage(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}
