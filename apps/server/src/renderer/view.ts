// Pure view logic: what each control should say and allow for a given server state.
// Kept free of the DOM so the rules are unit tested (tests/renderer.test.ts).
import type { AdvertPictureInfo, Listing, Progress, ServerState, ServerStatus, Settings } from '../shared/types.ts'
import { countdown } from './format.ts'

/** Running in any form: starting, online, not answering or stopping. */
export const isActive = (status: ServerStatus): boolean => status !== 'Offline' && status !== 'Failed'

/** Between states: controls that need a settled server stay disabled. */
export const isBusy = (status: ServerStatus): boolean => isActive(status) && status !== 'Online'

/**
 * On its way up or down, after a start or stop: neither can be asked for again until it's done. Unlike isBusy, this
 * leaves out a server that doesn't answer, which the host must still be able to stop.
 */
export const isChanging = (status: ServerStatus): boolean => status === 'Starting' || status === 'Stopping'

/** Why a control that needs a settled server is disabled now, or undefined when the server is settled. */
export function busyReason(status: ServerStatus): string | undefined {
  if (status === 'Starting') return 'Wait for the server to start.'
  if (status === 'Stopping') return 'Wait for the server to stop.'
  if (status === 'No response') return "The server isn't answering. Wait for it, or stop it."
  return undefined
}

export type Toggle = {
  action: 'start' | 'stop' | 'setup'
  label: string
  icon: 'i-play' | 'i-stop' | 'i-sliders'
  disabled: boolean
}

/**
 * The main button: stop a running server, start a ready one, or open the set-up window first. While the server
 * starts or stops, it says so and can't be used.
 */
export function toggle(status: ServerStatus, needsSetup: boolean): Toggle {
  if (status === 'Starting') return { action: 'start', label: 'Starting…', icon: 'i-play', disabled: true }
  if (status === 'Stopping') return { action: 'stop', label: 'Stopping…', icon: 'i-stop', disabled: true }
  if (isActive(status)) return { action: 'stop', label: 'Stop', icon: 'i-stop', disabled: false }
  if (needsSetup) return { action: 'setup', label: 'Set up', icon: 'i-sliders', disabled: false }
  return { action: 'start', label: 'Start', icon: 'i-play', disabled: false }
}

export type PlayButton = { disabled: boolean; title: string }

/** The Play button: it opens the game on this server, which has to be online to join. */
export function playButton(status: ServerStatus): PlayButton {
  if (status === 'Online') return { disabled: false, title: 'Play on this server in a new tab' }
  return { disabled: true, title: 'Start the server to play on it' }
}

/** Seconds since the server came up, or 0 when it isn't running. */
export function uptime(state: ServerState, now: number): number {
  return state.since ? Math.max(0, (now - state.since) / 1000) : 0
}

/** "de_inferno in 11:20" while rotation is on, otherwise a short reason. */
export function nextMap(state: ServerState, rotate: boolean, now: number): string {
  if (state.next && state.until) return `${state.next} in ${countdown((state.until - now) / 1000)}`
  if (!rotate) return 'Rotation off'
  return isActive(state.status) ? '…' : 'Starts with the server'
}

export type AmxxView = { available: boolean; enabled: boolean; state: ServerState }

export function amxxStatus({ available, enabled, state }: AmxxView): string {
  if (!available) return 'Unavailable'
  if (!enabled) return 'Off'
  if (state.status !== 'Online') return 'Enabled'
  return state.amxxLoaded ? 'Loaded' : 'Unconfirmed'
}

export function pluginHint({ available, state }: Pick<AmxxView, 'available' | 'state'>): string {
  if (!available) return "Plugins need AMX Mod X, which this copy of Frag16 Server doesn't include."
  if (state.status === 'Stopping') return 'Plugins can change once the server has stopped.'
  if (state.unconfirmed?.length) return 'Plugin startup unconfirmed. Check the console for errors.'
  if (isActive(state.status)) return 'Stop the server to change plugins.'
  return 'Changes save straight away and apply on the next start. One game mode at a time.'
}

export type PluginSettingsView = Pick<AmxxView, 'available' | 'state'> & { name: string; on: boolean }

/** The hint under a plugin's settings: why they can't change, or what a change does. */
export function settingsHint({ available, state, name, on }: PluginSettingsView): string {
  if (!available) return pluginHint({ available, state })
  if (state.status === 'Stopping') return `${name}'s settings can change once the server has stopped.`
  if (isActive(state.status)) return `Stop the server to change ${name}'s settings.`
  if (!on) return `${name} is off. Its settings are kept for when it's on.`
  return 'Changes save straight away and apply on the next start.'
}

/** A count to two significant figures, as words show it: 119 is "120", 2,186 is "2,200". */
const roughly = (count: number): string => Number(count.toPrecision(2)).toLocaleString('en')

/** What a climb comes to, under its chart: "Level 10 after about 120 kills". */
export const climbCaption = (climb: readonly number[]): string =>
  `Level ${climb.length} after about ${roughly(climb.at(-1) ?? 0)} kills`

/** A plugin's settings in a few words, for its row and its cog: "XP: Saved". */
export const settingsSummary = (settings: readonly { setting: { name: string }; choice: { name: string } }[]): string =>
  settings.map(({ setting, choice }) => `${setting.name}: ${choice.name}`).join(', ')

/** The most a picture file may weigh: the page decodes it, so a huge one would stall the tab. */
export const PICTURE_MAX_BYTES = 8 * 1024 * 1024

/** Why a file can't be the advertisement picture, or undefined when it can. */
export function pictureFileProblem(file: { name: string; type: string; size: number }): string | undefined {
  if (file.type && !file.type.startsWith('image/')) return `${file.name} is not a picture. Use a PNG, JPG, WebP or GIF.`
  if (file.size > PICTURE_MAX_BYTES) return `${file.name} is too big. Use a picture under 8 MB.`
  return undefined
}

/** A stored picture's facts in one line: "256×128 · 41 colours · transparent: no · 12 KB". */
export const pictureMeta = ({ width, height, colors, transparent, bytes }: AdvertPictureInfo): string =>
  `${width}×${height} · ${colors} ${colors === 1 ? 'colour' : 'colours'} · transparent: ${transparent ? 'yes' : 'no'} · ${Math.max(1, Math.round(bytes / 1024))} KB`

export function rosterEmpty(state: ServerState): string {
  if (state.players) return 'Waiting for player details…'
  return state.status === 'Online'
    ? 'No one is playing. The address under the name is how they join.'
    : 'Players will appear here when the server is online.'
}

/** Who can reach the server. In a container that is up to Docker's port mapping, not a setting. */
export type Network = Pick<Settings, 'lan' | 'listed'>

/** Who can reach the server. In a browser an unlisted server is still reachable where Docker publishes its port. */
export const networkLabel = ({ lan, listed }: Network, web = false): string =>
  listed
    ? 'Internet, listed publicly'
    : web
      ? 'Published by Docker, unlisted'
      : lan
        ? 'Local network (LAN)'
        : 'This computer only'

/** The Network choice in Settings for these settings, and back. */
export type Access = 'local' | 'lan' | 'internet'
export const accessOf = ({ lan, listed }: Network): Access => (listed ? 'internet' : lan ? 'lan' : 'local')
export const networkOf = (access: string): Network => ({
  lan: access === 'lan' || access === 'internet',
  listed: access === 'internet'
})

/** The line under Network about frag16.com's list, while a listed server is online. */
export function listingView(
  listing: Listing | undefined,
  state: ServerState
): { text: string; problem: boolean } | undefined {
  if (!listing || state.status !== 'Online') return undefined
  return { text: listing.text, problem: listing.status === 'problem' }
}

/** The note under the Network choice: what opening the server up means. */
export function accessNote(access: string, port: number, services = 27023): string | undefined {
  if (access === 'lan') return 'LAN opens the port on all IPv4 interfaces. Use it only on a network you trust.'
  if (access === 'internet') {
    return (
      `Lists the server on frag16.com and Xash3D's master servers, and lets anyone join. Players on the internet ` +
      `need UDP port ${port} for gameplay and port ${services} on TCP and UDP for listings, downloads and web play.`
    )
  }
  return undefined
}

/**
 * The line under the server's name: why it failed, or what it still needs. Nothing while it runs or is ready to: the
 * status and the main button say that.
 */
export function hint(
  state: ServerState,
  setup: { installed: boolean; engineOutdated: boolean; folder: string }
): string | undefined {
  if (state.status === 'Failed') return state.error ?? 'The server stopped unexpectedly. Check the console.'
  if (isActive(state.status)) return undefined
  if (!setup.installed) return 'Set up the engine to get started.'
  if (!setup.folder) return 'Choose the folder with the game files to get started.'
  if (setup.engineOutdated) return 'An engine update is ready in the app settings, under Game files.'
  return undefined
}

export type SwitchView = { label: string; note: string; disabled: boolean }

/** The Change mode window's button and note: `same` when the picked mode is the one that runs, `busy` while it switches. */
export function switchView(status: ServerStatus, same: boolean, busy: boolean): SwitchView {
  if (busy) return { label: 'Switching…', note: 'Maps the new mode lacks give way to its own.', disabled: true }
  const wait = busyReason(status)
  const running = isActive(status)
  return {
    label: running ? 'Stop and switch' : 'Switch',
    note: same
      ? 'The server runs this mode already.'
      : (wait ??
        (running
          ? 'The server stops, then starts again in the new mode.'
          : 'The server starts in this mode next time.')),
    disabled: same || !!wait
  }
}

const megabytes = (bytes: number): number => Math.round(bytes / 1e6)

/** A download's progress in words: its stage, then megabytes while downloading or a share while checking files. */
export function downloadLabel({ stage, done, total }: Progress): string {
  const name = stage.charAt(0).toUpperCase() + stage.slice(1)
  if (stage === 'downloading') return `${name}… ${megabytes(done)} of ${megabytes(total)} MB`
  return `${name}… ${Math.floor((done / total) * 100)}%`
}

/** A download's progress as a share, 0 to 100. */
export const downloadShare = ({ done, total }: Progress): number =>
  total > 0 ? Math.min(100, Math.max(0, (done / total) * 100)) : 0

/**
 * The address players use, as a browser page shows it: inside a container the server only knows its own network's
 * address, so the host name the page was reached at goes in its place, with the server's port.
 */
export function pageAddress(address: string, hostname: string): string {
  const port = address.slice(address.lastIndexOf(':') + 1)
  return hostname ? `${hostname}:${port}` : address
}

/** The browser tab's title for a server's page: its name first, so a row of tabs tells the servers apart. */
export const pageTitle = (name: string): string => (name.trim() ? `${name.trim()} · Frag16 Server` : 'Frag16 Server')
