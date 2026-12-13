// Pure text formatting for the renderer. No DOM, so it runs under `node --test`.
import type { LogLevel } from '../shared/types.ts'

/** Seconds as hh:mm:ss. Negative and fractional values are clamped and floored. */
export function duration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  return [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60]
    .map(part => String(part).padStart(2, '0'))
    .join(':')
}

/** A countdown: m:ss under an hour, h:mm:ss above. */
export function countdown(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds))
  const clock = `${Math.floor(total / 60) % 60}:${String(total % 60).padStart(2, '0')}`
  return total >= 3600 ? `${Math.floor(total / 3600)}:${clock.padStart(5, '0')}` : clock
}

/** Local time of day as HH:MM:SS. */
export function timeOfDay(ms: number): string {
  return new Date(ms).toTimeString().slice(0, 8)
}

export const logLabels: Record<LogLevel, string> = {
  output: 'GAME',
  info: 'INFO',
  error: 'ERROR',
  success: 'OK',
  input: 'CMD'
}

/** A count and its noun: "1 player", "2 players". */
export const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`
