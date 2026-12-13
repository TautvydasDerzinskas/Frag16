import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

/** The lines one of native/'s patches adds to a file, without the line ending. */
function addedTo(name: string, file: string): string[] {
  const patch = fs.readFileSync(new URL(`../native/${name}`, import.meta.url), 'utf8')
  const start = patch.indexOf(`diff --git a/${file} `)
  assert.notEqual(start, -1, `${name} changes ${file}`)
  const end = patch.indexOf('\ndiff --git ', start + 1)
  return patch.slice(start, end === -1 ? undefined : end).split('\n')
    .filter(line => line.startsWith('+') && !line.startsWith('+++')).map(line => line.slice(1).replace(/\r$/, ''))
}

/** The lines zp508.patch adds to one file of the release, keyed by its name. */
const added = (file: string): string[] => addedTo('zp508.patch', `scripting/zp50/${file}`)

// Each ZP notice the web HUD draws in its place, by the release file that shows it.
const NOTICES: Record<string, string[]> = {
  'zp50_gamemodes.sma': ['NOTICE_VIRUS_FREE'],
  'zp50_gamemode_infection.sma': ['NOTICE_FIRST'],
  'zp50_gamemode_multi.sma': ['NOTICE_MULTI'],
  'zp50_gamemode_swarm.sma': ['NOTICE_SWARM'],
  'zp50_gamemode_nemesis.sma': ['NOTICE_NEMESIS'],
  'zp50_gamemode_survivor.sma': ['NOTICE_SURVIVOR'],
  'zp50_gamemode_plague.sma': ['NOTICE_PLAGUE'],
  'zp50_gamemode_armageddon.sma': ['NOTICE_ARMAGEDDON'],
  'zp50_effects_infect.sma': ['NOTICE_INFECT', 'NOTICE_INFECT2'],
  'zp50_team_scoring.sma': ['WIN_HUMAN', 'WIN_ZOMBIE', 'WIN_NO_ONE'],
}

test("Zombie Plague's notices skip players whose HUD the web client draws", () => {
  for (const [file, keys] of Object.entries(NOTICES)) {
    const lines = added(file)
    assert.ok(lines.includes('#include <outpost_hud>'), `${file} includes outpost_hud`)
    for (const key of keys) {
      const sends = lines.filter(line => line.includes(`"${key}"`))
      assert.equal(sends.length, 1, `${file} sends ${key} once`)
      assert.match(sends[0] ?? '', /^\s*outpost_sync_hud\(g_HudSync, "%L", LANG_PLAYER, /, `${file} sends ${key} past web players`)
    }
  }
  // The player's own health, class and ammo packs, drawn at the bottom left where the web HUD has its own.
  const info = added('zp50_hud_info.sma')
  assert.ok(info.includes('#include <outpost_hud>'))
  assert.ok(info.includes('\telse if (!outpost_web_hud(ID_SHOWHUD))'), 'zp50_hud_info skips web players')
})

// A plugin's cvar can carry Xash3D's "extended cvar" marker in its next field (YaPB's do). Metamod registers its own
// short copy with the engine, so copying that field made the engine write past the copy: YaPB's cvars came back
// missing, or the server crashed while starting.
test("Metamod never passes a plugin cvar's link on to the engine", () => {
  const lines = addedTo('metamod-p.patch', 'metamod/mreg.cpp')
  assert.ok(lines.includes('\tdata->next = NULL;'), 'MRegCvar::set clears next')
  assert.ok(!lines.some(line => /data->next\s*=\s*src->next/.test(line)), 'MRegCvar::set does not copy next')
})
