// Form steps that wait on the main process. Each keeps what the host typed or picked while the wait ran: the
// fields stay usable, and a late answer mustn't overwrite newer input. Also the Start/Stop button's click, which waits
// the same way.
import type { Toggle } from './view.ts'

/**
 * Sends a text field's line. The field is cleared before the wait, so a line typed while this one goes out stays;
 * if sending fails, the line comes back, but only into a field that is still empty.
 */
export async function sendLine(field: { value: string }, send: (line: string) => Promise<void>): Promise<void> {
  const line = field.value
  field.value = ''
  try {
    await send(line)
  } catch (error) {
    if (!field.value) field.value = line
    throw error
  }
}

/** How many picks each picker has started, so a failure can tell whether a newer pick followed it. */
const picks = new WeakMap<object, number>()

/**
 * Applies a picker's new value. If that fails, the picker goes back to `saved`, focused or not, and the error goes
 * on; but a pick made while this one waited stays, whatever happens to this one.
 */
export async function pickOrRevert(
  picker: { value: string },
  saved: string,
  change: (value: string) => Promise<void>
): Promise<void> {
  const pick = (picks.get(picker) ?? 0) + 1
  picks.set(picker, pick)
  try {
    await change(picker.value)
  } catch (error) {
    if (picks.get(picker) === pick) picker.value = saved
    throw error
  }
}

/**
 * The saved values with only the host's edits from the form on top, so a field the host didn't touch keeps its
 * saved value even when the form shows an older one.
 */
export function withEdits<T extends object>(saved: T, form: T, edited: Iterable<keyof T>): T {
  const result = { ...saved }
  for (const key of edited) result[key] = form[key]
  return result
}

/**
 * After a save, forgets the edits it saved. `edited` maps each edited field to the edit count when it last changed;
 * `submitted` is a copy taken when the save started. A field edited again while the save ran stays edited.
 */
export function settle<K>(edited: Map<K, number>, submitted: ReadonlyMap<K, number>): void {
  for (const [key, at] of submitted) {
    if (edited.get(key) === at) edited.delete(key)
  }
}

/**
 * Saves a form, then refills it with what was saved, unless it was edited while the save ran: `edits` counts the
 * host's edits. Returns whether the form was refilled.
 */
export async function saveForm<T>(
  save: () => Promise<T>,
  edits: () => number,
  fill: (saved: T) => void
): Promise<boolean> {
  const before = edits()
  const saved = await save()
  if (edits() !== before) return false
  fill(saved)
  return true
}

export type ToggleSteps = {
  /** Opens the set-up window, for a server that lacks something it needs. */
  setup(): void
  /** Shows the console. */
  watch(): void
  start(): Promise<unknown>
  stop(): Promise<unknown>
  /** Locks the button from the click until the call returns, which covers the time before the first status update. */
  lock(locked: boolean): void
}

/**
 * The Start/Stop button's click. The console opens before the call, so the host sees it from its first line, and focus
 * has left the button by the time it's disabled. A click while a call is on its way does nothing.
 */
export function toggleClick({ setup, watch, start, stop, lock }: ToggleSteps): (view: Toggle) => Promise<void> {
  let waiting = false
  return async ({ action, disabled }) => {
    if (waiting || disabled) return
    if (action === 'setup') return setup()
    watch()
    waiting = true
    lock(true)
    try {
      await (action === 'stop' ? stop() : start())
    } finally {
      waiting = false
      lock(false)
    }
  }
}
