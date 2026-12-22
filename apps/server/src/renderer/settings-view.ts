// Pure view logic for the Settings tab's Game rules and Bots sections, kept free of the DOM so it is unit tested
// (tests/renderer.test.ts).
import { type Applies, botCount, setByMode } from '../shared/game.ts'
import type { Bots, Rules, ServerState, ServerStatus } from '../shared/types.ts'
import { plural } from './format.ts'
import { busyReason, isActive } from './view.ts'

/** The phone layout's media query: `$narrow` in styles/app.scss, where the Settings sections turn into a row. */
export const phoneQuery = '(max-width: 599px)'

const sectionMoves: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }

/** The section an arrow, Home or End moves to from `index`: a column on desktops and a row on phones, so all four
 * arrows work. Undefined for any other key. */
export function sectionStep(key: string, index: number, count: number): number | undefined {
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  const move = sectionMoves[key]
  return move === undefined ? undefined : (index + move + count) % count
}

/** The tag beside a setting: when a saved change reaches the server. */
export const whenLabel = (applies: Applies, running: boolean): string => (running ? applies : 'at start')

/** The note beside the Save button: what saving does, or why it has to wait. */
export function savingNote(status: ServerStatus): string {
  const wait = busyReason(status)
  if (wait) return `${wait} Unsaved changes stay here.`
  return isActive(status)
    ? 'Saving applies each change as tagged. Nothing restarts.'
    : 'Saved settings apply when the server starts.'
}

/** People on the server: its players, less its bots. */
export const people = (state: ServerState): number =>
  isActive(state.status) ? Math.max(0, (state.players ?? 0) - (state.bots ?? 0)) : 0

/** Text with some of it in bold, as alternating plain and bold parts, so it can be drawn without HTML. */
export type Emphasis = { text: string; strong?: boolean }[]

/**
 * What these bot settings do: on a running server with its people now, otherwise once it starts. On a running server,
 * settings not saved yet say what saving them does, so they don't read as already in play.
 */
export function botSentence(bots: Bots, state: ServerState, slots: number, saved = true): Emphasis {
  const sentence = describeBots(bots, state, slots)
  const [first, ...rest] = sentence
  if (saved || !first || !isActive(state.status)) return sentence
  return [
    { text: 'Once you save: ' },
    { ...first, text: first.text.charAt(0).toLowerCase() + first.text.slice(1) },
    ...rest
  ]
}

function describeBots(bots: Bots, state: ServerState, slots: number): Emphasis {
  if (!bots.enabled) return [{ text: 'Bots are off.' }]
  if (!isActive(state.status)) {
    const total = Math.min(bots.fill, fillLimit(slots))
    return [
      { text: 'When the server runs, bots keep it at ' },
      { text: plural(total, 'player', 'players'), strong: true },
      { text: bots.playWhenEmpty ? '.' : ' once someone joins.' }
    ]
  }
  const online = people(state)
  if (!bots.playWhenEmpty && online === 0) return [{ text: 'No bots until someone joins.' }]
  const count = botCount(bots, online, slots)
  const who = { text: online ? plural(online, 'person', 'people') : 'No one', strong: true }
  if (!count) return [who, { text: ' online, so no bots are needed.' }]
  return [
    who,
    { text: ' online, so ' },
    { text: plural(count, 'bot', 'bots'), strong: true },
    { text: count === 1 ? ' plays. ' : ' play. ' },
    { text: 'One leaves each time someone joins.' }
  ]
}

export type Slot = 'person' | 'bot' | 'free'

/** The slot strip: who would fill each player slot with these settings, people first. */
export function slotCells(bots: Bots, state: ServerState, slots: number): Slot[] {
  const online = Math.min(people(state), slots)
  const count = botCount(bots, online, slots)
  return Array.from({ length: slots }, (_, index) =>
    index < online ? 'person' : index < online + count ? 'bot' : 'free'
  )
}

export type EngineView = { text: string; button?: { label: string; disabled: boolean } }

/** The engine's row under General: what is installed, and the button that installs or updates it when there's a need. */
export function engineView(
  { installed, engineOutdated }: { installed: boolean; engineOutdated: boolean },
  { active, downloading, other }: { active: boolean; downloading: boolean; other: boolean }
): EngineView {
  if (downloading)
    return {
      text: 'Downloading and verifying files…',
      button: { label: installed ? 'Updating…' : 'Installing…', disabled: true }
    }
  if (!installed)
    return {
      text: 'Downloads the engine and CS module from GitHub.',
      button: { label: 'Install engine', disabled: other }
    }
  if (!engineOutdated) return { text: 'Engine and CS server module installed.' }
  return {
    text: active
      ? 'An update is ready. Stop the server to install it.'
      : 'An update is ready. Your settings, admins and plugins stay.',
    button: { label: 'Update engine', disabled: active || other }
  }
}

/** Why the Bots section can't be used yet, if it can't. */
export function botsBlocked({
  installed,
  botsInstalled
}: {
  installed: boolean
  botsInstalled: boolean
}): string | undefined {
  if (!installed) return 'Install the engine under General first. Bots come with it.'
  if (!botsInstalled) return 'This engine was installed before Frag16 Server had bots. Download YaPB to add them.'
  return undefined
}

/** The most players bots fill a server to: they always leave one slot free for a person to join (botCount). */
export const fillLimit = (slots: number): number => slots - 1

/** AMX Mod X as Settings sees it: built into this copy of Frag16 Server, switched on, and fitting the game library. */
export type AmxxState = { available: boolean; enabled: boolean; gamedataMismatch: boolean; plugins: readonly string[] }

/** Why a rule that Frag16 Server's AMX Mod X plugin carries out can't be changed here, if it can't. */
export function amxxBlocked(amxx: AmxxState): string | undefined {
  return !amxx.available || !amxx.enabled
    ? "Needs AMX Mod X, which this copy of Frag16 Server doesn't include."
    : undefined
}

/** Why the shield rule can't be changed here, if it can't: only Frag16 Server's AMX Mod X plugin can block it. */
export function shieldBlocked(amxx: AmxxState): string | undefined {
  if (amxxBlocked(amxx)) return amxxBlocked(amxx)
  // Without gamedata the CStrike module reports no buys, so the plugin can't refuse a shield.
  if (amxx.gamedataMismatch)
    return "AMX Mod X can't enforce this: the installed game library isn't the one it was built for."
  return undefined
}

/** The game mode that sets a rule itself, as the reason it can't change here, while AMX Mod X runs that mode. */
export function modeLock(rule: keyof Rules, amxx: AmxxState): string | undefined {
  if (!amxx.available || !amxx.enabled) return undefined
  const mode = setByMode(amxx.plugins, rule)
  return mode && `${mode} sets this itself.`
}

/** The status bar's bots cell, with the fill the server reaches with this many slots, as the Bots section shows it. */
export function botsStatus(bots: Bots, installed: boolean, slots: number): string {
  if (!installed) return 'Bots unavailable'
  return bots.enabled ? `YaPB · fill to ${Math.min(bots.fill, fillLimit(slots))}` : 'Bots off'
}

/** The dock's player count: people, then bots when there are any, of the slots. */
export function capacityLabel(state: ServerState, slots: number): string {
  const bots = isActive(state.status) ? (state.bots ?? 0) : 0
  return `${people(state)}${bots ? ` + ${plural(bots, 'bot', 'bots')}` : ''} / ${slots}`
}
