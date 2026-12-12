// Form steps that wait on the main process. Each keeps what the host typed or picked while the wait ran: the
// fields stay usable, and a late answer mustn't overwrite newer input.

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
export async function pickOrRevert(picker: { value: string }, saved: string, change: (value: string) => Promise<void>): Promise<void> {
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
export function withEdits<T extends object>(saved: T, form: T, edited: ReadonlySet<keyof T>): T {
  const result = { ...saved }
  for (const key of edited) result[key] = form[key]
  return result
}

/**
 * Saves a form, then refills it with what was saved, unless it was edited while the save ran: `edits` counts the
 * host's edits. Returns whether the form was refilled.
 */
export async function saveForm<T>(save: () => Promise<T>, edits: () => number, fill: (saved: T) => void): Promise<boolean> {
  const before = edits()
  const saved = await save()
  if (edits() !== before) return false
  fill(saved)
  return true
}
