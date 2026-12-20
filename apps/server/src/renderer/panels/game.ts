// The Settings tab's Game rules and Bots sections. Their controls are built once from the shared rule and bot
// definitions, then set from the Settings tab's draft on every render. A change goes back to that draft.
import {
  botApplies,
  formatMinutes,
  formatMoney,
  ruleApplies,
  skills,
  step,
  steps,
  type Steps
} from '../../shared/game.ts'
import type { Bots, Rules } from '../../shared/types.ts'
import {
  choice,
  type Row,
  setChoice,
  setRow,
  setStepper,
  setSwitch,
  settingRow,
  stepper,
  toggleSwitch
} from '../controls.ts'
import { $, element } from '../dom.ts'
import {
  type AmxxState,
  amxxBlocked,
  botSentence,
  botsBlocked,
  fillLimit,
  modeLock,
  shieldBlocked,
  slotCells,
  whenLabel
} from '../settings-view.ts'
import type { AppData } from '../store.ts'
import { isActive } from '../view.ts'

/** The settings being edited: saved values with the host's unsaved changes on top. */
export type Draft = { rules: Rules; bots: Bots; slots: number }
export type Change = { rules?: Partial<Rules>; bots?: Partial<Bots> }
type View = { data: AppData; draft: Draft; running: boolean }

const updates: ((view: View) => void)[] = []

type Switches<T> = { [K in keyof T]: T[K] extends boolean ? K : never }[keyof T]

/** Adds a row to `list` and remembers how to set it. */
function add(list: string, row: Row, update: (view: View) => void, className?: string): void {
  if (className) row.root.classList.add(className)
  $(list).append(row.root)
  updates.push(update)
}

/** The reason a rule can't be changed here, if any: a game mode sets it, or it needs AMX Mod X. */
function ruleLock(rule: keyof Rules, { data }: View): string | undefined {
  const amxx: AmxxState = {
    available: data.amxxAvailable,
    enabled: data.settings.amxx.enabled,
    gamedataMismatch: data.gamedataMismatch,
    plugins: data.settings.amxx.plugins
  }
  if (rule === 'shield') return shieldBlocked(amxx)
  if (rule === 'bombTimer') return amxxBlocked(amxx)
  // The warmup is a plugin's too, and the modes that own their rounds have none.
  if (rule === 'warmup') return amxxBlocked(amxx) ?? modeLock(rule, amxx)
  return modeLock(rule, amxx)
}

function ruleSwitch(change: (patch: Change) => void, rule: Switches<Rules>, label: string, hint?: string): void {
  const control = toggleSwitch(label, on => change({ rules: { [rule]: on } }))
  const row = settingRow(label, control)
  add('#ruleRows', row, view => {
    const lock = ruleLock(rule, view)
    setSwitch(control, view.draft.rules[rule], !!lock)
    setRow(row, whenLabel(ruleApplies[rule], view.running), lock ?? hint, !!lock)
  })
}

function ruleStepper(
  change: (patch: Change) => void,
  rule: Steps,
  label: string,
  format: (value: number) => string
): void {
  const values = steps[rule]
  let current = 0
  const control = stepper(label, direction => change({ rules: { [rule]: step(values, current, direction) } }))
  const row = settingRow(label, control.root)
  add('#roundRows', row, view => {
    current = view.draft.rules[rule]
    const lock = ruleLock(rule, view)
    setStepper(
      control,
      format(current),
      { min: current <= (values[0] ?? 0), max: current >= (values.at(-1) ?? 0) },
      !!lock
    )
    setRow(row, whenLabel(ruleApplies[rule], view.running), lock, !!lock)
  })
}

function botRows(change: (patch: Change) => void): void {
  const bots = (patch: Partial<Bots>) => change({ bots: patch })
  const blocked = ({ data }: View) => !!botsBlocked(data)
  const tag = (key: keyof Bots, { running }: View) => whenLabel(botApplies[key], running)

  const enabled = toggleSwitch('Bots', on => bots({ enabled: on }))
  const master = settingRow('Bots', enabled)
  add(
    '#botRows',
    master,
    view => {
      setSwitch(enabled, view.draft.bots.enabled, blocked(view))
      setRow(master, tag('enabled', view), undefined)
    },
    'master'
  )

  let fill = 0
  const fillTo = stepper('Fill to', direction => bots({ fill: fill + direction }))
  const fillRow = settingRow('Fill to', fillTo.root)
  add('#botRows', fillRow, view => {
    const most = fillLimit(view.draft.slots)
    fill = Math.min(view.draft.bots.fill, most)
    setStepper(
      fillTo,
      `${fill} ${fill === 1 ? 'player' : 'players'}`,
      { min: fill <= 1, max: fill >= most },
      blocked(view)
    )
    setRow(fillRow, tag('fill', view), 'Bots make up the rest and leave as people join.')
  })

  const skill = choice(
    'Skill',
    skills.map((name, index) => [index, name] as const),
    value => bots({ skill: value })
  )
  const skillRow = settingRow('Skill', skill)
  add('#botRows', skillRow, view => {
    setChoice(skill, view.draft.bots.skill, blocked(view))
    setRow(skillRow, tag('skill', view), undefined)
  })

  const empty = toggleSwitch('Play on an empty server', on => bots({ playWhenEmpty: on }))
  const emptyRow = settingRow('Play on an empty server', empty)
  add('#botRows', emptyRow, view => {
    setSwitch(empty, view.draft.bots.playWhenEmpty, blocked(view))
    setRow(emptyRow, tag('playWhenEmpty', view), 'Bots keep playing while no one is on.')
  })

  const team = choice(
    "Bots' team",
    [
      ['any', 'Both'],
      ['T', 'T'],
      ['CT', 'CT']
    ] as const,
    value => bots({ team: value })
  )
  const teamRow = settingRow("Bots' team", team)
  add('#botRows', teamRow, view => {
    setChoice(team, view.draft.bots.team, blocked(view))
    setRow(teamRow, tag('team', view), undefined)
  })
}

export function init(change: (patch: Change) => void): void {
  ruleSwitch(change, 'friendlyFire', 'Friendly fire')
  ruleSwitch(change, 'shield', 'Tactical shield', 'Counter-terrorists may buy it.')
  ruleSwitch(change, 'bombTimer', 'Bomb countdown', 'The round timer counts down the planted bomb.')
  ruleSwitch(change, 'warmup', 'Warmup', 'The first round on a map counts down as a warmup, then the match restarts.')
  ruleSwitch(change, 'teamBalance', 'Team balance', 'Teams differ by two players at most.')
  ruleSwitch(change, 'allTalk', 'All talk', 'Both teams and the dead hear everyone.')
  ruleSwitch(change, 'flashlight', 'Flashlight')
  ruleSwitch(change, 'footsteps', 'Footsteps')
  ruleSwitch(
    change,
    'kickTeamKillers',
    'Kick team killers',
    'After three team kills, and idle players after two rounds. Never admins.'
  )
  const view = choice(
    'Dead players watch',
    [
      ['eyes', 'Team, first person'],
      ['team', 'Own team'],
      ['any', 'Anyone']
    ] as const,
    value => change({ rules: { deadView: value } })
  )
  const viewRow = settingRow('Dead players watch', view)
  add('#ruleRows', viewRow, ({ draft, running }) => {
    setChoice(view, draft.rules.deadView, false)
    setRow(viewRow, whenLabel(ruleApplies.deadView, running), undefined)
  })
  ruleStepper(change, 'roundTime', 'Round time', formatMinutes)
  ruleStepper(change, 'freezeTime', 'Freeze time', seconds => `${seconds} s`)
  ruleStepper(change, 'buyTime', 'Buy time', formatMinutes)
  ruleStepper(change, 'startMoney', 'Start money', formatMoney)
  botRows(change)
}

export function render(data: AppData, draft: Draft, downloading: boolean): void {
  const view: View = { data, draft, running: isActive(data.state.status) }
  for (const update of updates) update(view)

  const reason = botsBlocked(data)
  $('#botsBlocked').hidden = !reason
  $('#botsBlockedText').textContent = reason ?? ''
  const download = $<HTMLButtonElement>('#installBots')
  download.hidden = !data.installed || data.botsInstalled
  download.disabled = downloading || view.running
  download.textContent = downloading ? 'Downloading…' : 'Download YaPB'
  $('#botGroup').classList.toggle('off', !draft.bots.enabled || !!reason)

  $('#botSlots').replaceChildren(
    ...slotCells(draft.bots, data.state, draft.slots).map(slot => element('i', undefined, slot))
  )
  const saved = JSON.stringify(draft.bots) === JSON.stringify(data.settings.bots)
  $('#botSentence').replaceChildren(
    ...botSentence(draft.bots, data.state, draft.slots, saved).map(({ text, strong }) =>
      strong ? element('b', text) : document.createTextNode(text)
    )
  )
}
