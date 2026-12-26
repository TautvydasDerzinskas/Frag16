// Drives the built app (dist/) with Playwright. Run with `npm run test:desktop`; see the README for
// AMXX, LIVE, ENGINE and ROTATE.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { _electron, type ElectronApplication } from 'playwright-core'
import { identity } from '../src/main/certificate.ts'
import { desktopPlay } from '../src/main/desktop-play.ts'
import { query } from '../src/games/cs16/query.ts'
import type * as Tray from '../src/main/tray.ts'

const mac = process.platform === 'darwin'
const electron = createRequire(import.meta.url)('electron') as string
/** main.ts puts the tray module on globalThis when FRAG16_TEST is set. Inlined where used, since
 * Playwright serialises the functions it runs in the main process. */
type TrayScope = { frag16Tray: typeof Tray }

async function trayClick(app: ElectronApplication, id: string): Promise<void> {
  await app.evaluate((_electron, action) => {
    ;(globalThis as unknown as TrayScope).frag16Tray.current()?.getMenuItemById(action)?.click()
  }, id)
}

async function checkWindow(app: ElectronApplication, visible: boolean): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const ok = await app.evaluate(({ app, BrowserWindow }, expected) => {
      const windows = BrowserWindow.getAllWindows()
      return (
        windows.length === 1 &&
        windows[0]?.isVisible() === expected &&
        (!expected || !windows[0]?.isMinimized()) &&
        (!app.dock || app.dock.isVisible() === expected)
      )
    }, visible)
    if (ok) return
    await delay(100)
  }
  const actual = await app.evaluate(({ app, BrowserWindow }) => ({
    dock: app.dock?.isVisible(),
    windows: BrowserWindow.getAllWindows().map(w => ({ visible: w.isVisible(), minimized: w.isMinimized() }))
  }))
  assert.fail('Expected visibility ' + visible + ', got ' + JSON.stringify(actual))
}

// Exercise the actual bundled Node executable and QUIC module even in runs without a game engine.
async function checkListener() {
  const dir = path.resolve(import.meta.dirname, '../dist/direct')
  const listener = await desktopPlay(
    0,
    '127.0.0.1',
    'https://frag16.com',
    27015,
    { dir, game: dir, server: dir, running: () => null },
    await identity(Date.now())
  )
  try {
    assert.ok(listener.alive)
    assert.equal(listener.active, 0)
  } finally {
    await listener.close()
  }
  assert.equal(listener.alive, false)
}

async function test(): Promise<void> {
  await checkListener()
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-'))
  const amxx = !!process.env.AMXX
  if (process.env.LIVE && process.env.ENGINE) {
    fs.cpSync(process.env.ENGINE, path.join(temp, 'engine-v1'), { recursive: true })
  }
  let app: ElectronApplication | undefined
  try {
    app = await _electron.launch({
      executablePath: electron,
      args: ['--user-data-dir=' + temp, '.'],
      env: { ...process.env, FRAG16_TEST: '1', FRAG16_REGISTRY: '0' }
    })
    const page = await app.firstWindow()
    const logText = async () => (await page.textContent('#logs')) ?? ''
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(10000)
    await page.waitForSelector('#name:not(:empty)')
    // A new host first gets the set-up window: the engine and the game's files, or on without them for now.
    if (await page.isVisible('#setup')) {
      assert.equal(await page.isDisabled('#setupOpen'), true)
      await page.click('#setupSkip')
      await page.waitForSelector('#setup', { state: 'hidden' })
    }
    // Every system Frag16 Server runs on keeps it in the tray, where closing the window only hides it.
    const tray = await page.evaluate(async () => (await window.frag16.snapshot()).hasTray)
    assert.equal(tray, true)
    if (tray) {
      // On Xvfb the first pointer click can stall waiting for two stable animation frames.
      // Exercise the real button with the keyboard and verify the native window on both sides.
      await checkWindow(app, true)
      const hide = page.locator('#hide')
      await hide.waitFor({ state: 'visible' })
      await hide.press('Enter')
      await checkWindow(app, false)
      await trayClick(app, 'show')
      await checkWindow(app, true)
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close())
      await checkWindow(app, false)
      await app.evaluate(({ app }) => {
        app.emit('second-instance')
      })
      await checkWindow(app, true)
    }
    // The dock opens on Players; its sections answer arrow keys and Cmd/Ctrl+number.
    assert.equal(await page.getAttribute('[data-section="roster"]', 'aria-selected'), 'true')
    await page.focus('[data-section="roster"]')
    await page.keyboard.press('ArrowRight')
    await page.waitForSelector('#terminal:not([hidden])')
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-section')), 'terminal')
    await page.keyboard.press((mac ? 'Meta' : 'Control') + '+8')
    await page.waitForSelector('#general:not([hidden])')
    assert.equal(await page.isHidden('#terminal'), true)
    // The app's own window: a theme applies at once and is remembered, and the game's files are a page of it.
    await page.click('#openApp')
    await page.click('[aria-label="Theme"] [role="radio"]:has-text("Light")')
    assert.equal(await page.getAttribute('html', 'data-theme'), 'light')
    await page.reload()
    await page.waitForSelector('#name:not(:empty)')
    assert.equal(await page.getAttribute('html', 'data-theme'), 'light')
    if (await page.isVisible('#setup')) await page.click('#setupSkip')
    await page.click('#openApp')
    await page.click('[aria-label="Theme"] [role="radio"]:has-text("Dynamic")')
    await page.click('#appWindow [data-page="files"]')
    assert.ok(await page.isVisible('#refreshMaps'))
    assert.ok(await page.isEnabled('#refreshMaps'))
    assert.ok(await page.innerText('#mapPackState'))
    if (process.env.LIVE && !process.env.ENGINE) {
      await page.click('#install')
      await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>('#install')?.disabled, null, {
        timeout: 120000
      })
      assert.equal(await page.innerText('#error'), '')
    }
    await page.keyboard.press('Escape')
    await page.waitForSelector('#appWindow', { state: 'hidden' })
    await page.click('[data-section="general"]')
    await page.fill('#serverName', 'Frag16 Server Test')
    await page.fill('#port', '27057')
    await page.selectOption('#mapChoice', 'de_dust2')
    await page.click('#save')
    await page.waitForFunction(() => document.querySelector('#name')?.textContent === 'Frag16 Server Test')
    assert.equal(await page.innerText('#toast'), 'Settings saved.')
    assert.equal(await page.isHidden('#error'), true)
    // Rules save with the rest of the form.
    await page.click('[data-section="rules"]')
    await page.waitForSelector('#rules:not([hidden])')
    assert.equal(await page.isHidden('#general'), true)
    const friendlyFire = '#ruleRows [role="switch"][aria-label="Friendly fire"]'
    const roundTime = '#roundRows [aria-label="Round time"]'
    await page.click(friendlyFire)
    assert.equal(await page.getAttribute(friendlyFire, 'aria-checked'), 'true')
    await page.click(roundTime + ' button[aria-label="More"]')
    assert.equal(await page.innerText(roundTime + ' output'), '2 min 45 s')
    // Stepping down to the end with the keyboard disables Less, so focus moves to More and the arrows keep working.
    const freezeTime = '#roundRows [aria-label="Freeze time"]'
    await page.focus(freezeTime + ' button[aria-label="Less"]')
    for (let second = 6; second > 0; second--) await page.keyboard.press('ArrowDown')
    assert.equal(await page.innerText(freezeTime + ' output'), '0 s')
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'More')
    await page.keyboard.press('ArrowUp')
    assert.equal(await page.innerText(freezeTime + ' output'), '1 s')
    await page.click('[data-section="bots"]')
    // Without an engine (LIVE=1 installs or copies one), bots can't be set up yet.
    if (!(await page.evaluate(() => window.frag16.snapshot())).installed) {
      assert.match(await page.innerText('#botsBlockedText'), /Install the engine/)
      assert.equal(await page.isDisabled('#botRows [role="switch"][aria-label="Bots"]'), true)
    }
    await page.click('#save')
    let rules = { friendlyFire: false, roundTime: 0, freezeTime: 6 }
    for (let attempt = 0; attempt < 50 && !rules.friendlyFire; attempt++) {
      rules = await page.evaluate(async () => (await window.frag16.snapshot()).settings.rules)
      await delay(100)
    }
    assert.deepEqual([rules.friendlyFire, rules.roundTime, rules.freezeTime], [true, 2.75, 1])
    // A field that fails in a hidden section brings its section back, so the browser can say what is wrong.
    await page.click('[data-section="general"]')
    await page.fill('#serverName', '')
    await page.click('[data-section="rules"]')
    await page.click('#save')
    await page.waitForSelector('#general:not([hidden])')
    assert.equal(await page.isHidden('#rules'), true)
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'serverName')
    await page.fill('#serverName', 'Frag16 Server Test')
    await page.click('[data-section="general"]')
    await page.click('[data-section="roster"]')
    assert.match(await page.innerText('#empty'), /Players|playing/)
    // Exercise roster rendering without requiring a second game installation.
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.webContents.send('state', {
        status: 'Online',
        players: 2,
        slots: 16,
        map: 'de_dust2',
        roster: [
          { name: '<tester>', score: 4, seconds: 75 },
          { name: 'Bot', score: -1, seconds: -1 }
        ]
      })
    })
    await page.waitForSelector('#roster tbody tr')
    assert.match(await page.innerText('#roster tbody'), /<tester>\s+4\s+00:01:15/)
    assert.equal(await page.locator('#roster tbody tr').count(), 2)
    // With the admin plugin, a player has a role and a menu of actions; Esc goes up a level, then closes it.
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.webContents.send('state', {
        status: 'Online',
        players: 1,
        slots: 16,
        map: 'de_dust2',
        roster: [{ name: 'Moss', score: 2, seconds: 30, userid: 7, role: 'admin', bot: false }]
      })
    })
    await page.waitForSelector('#roster button[aria-label="Actions for Moss"]')
    assert.equal(await page.innerText('#roster tbody .badge'), 'Admin')
    await page.click('#roster button[aria-label="Actions for Moss"]')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    assert.match(await page.innerText('#playerMenuTitle'), /Ban$/)
    await page.keyboard.press('Escape')
    assert.equal(await page.innerText('#playerMenuTitle'), 'Moss')
    await page.keyboard.press('Escape')
    assert.equal(await page.evaluate(() => document.querySelector('#playerMenu')?.matches(':popover-open')), false)
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Actions for Moss')
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.webContents.send('state', { status: 'Offline' })
    })
    // While the server starts or stops, the main button and what the server would refuse wait.
    for (const status of ['Starting', 'Stopping']) {
      await app.evaluate(({ BrowserWindow }, status) => {
        BrowserWindow.getAllWindows()[0]?.webContents.send('state', { status })
      }, status)
      await page.waitForSelector(`#status[data-status="${status}"]`)
      assert.equal(await page.innerText('#toggle'), status + '…')
      for (const id of ['#toggle', '#save', '#command button', '#invite'])
        assert.equal(await page.isDisabled(id), true, `${id} while ${status}`)
    }
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.webContents.send('state', { status: 'Offline' })
    })
    await page.waitForSelector('#toggle:enabled')
    assert.equal(await page.isEnabled('#save'), true)
    // Admins apply at once, so the form's Save goes away there; without AMX Mod X it says why it can't work.
    await page.click('[data-section="admins"]')
    await page.waitForSelector('#admins:not([hidden])')
    assert.equal(await page.isHidden('#settings > .actions'), true)
    assert.match(await page.innerText('#adminList'), /No admins/)
    if (!(await page.evaluate(() => window.frag16.snapshot())).amxxAvailable) {
      assert.equal(await page.isDisabled('#invite'), true)
      assert.equal(await page.isVisible('#adminsBlocked'), true)
      assert.equal(await page.isDisabled('#localAdminSwitch button'), true)
    } else {
      // A new server has it on. While the server is stopped nothing else redraws the switch, so saving must leave it
      // usable, with its focus.
      for (const on of ['false', 'true']) {
        await page.locator('#localAdminSwitch button').press('Space')
        await page.waitForSelector(`#localAdminSwitch button[aria-checked="${on}"]:enabled`, { timeout: 5000 })
        assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('role')), 'switch')
        const { settings } = await page.evaluate(() => window.frag16.snapshot())
        assert.equal(String(settings.localAdmin), on)
      }
      await page.click('#invite')
      await page.waitForFunction(() =>
        /Invite code|Install the engine/.test(document.querySelector('#toast')?.textContent ?? '')
      )
    }
    await page.click('[data-section="general"]')
    assert.equal(await page.isVisible('#settings > .actions'), true)
    await page.click('[data-section="rotation"]')
    await page.click('#add')
    await page.click('#pool > li:last-child button[title="Remove map"]')
    assert.equal(await page.locator('#pool > li').count(), 3)
    await page.locator('#pool input').first().fill('1')
    await page.check('#rotate')
    await page.click('#savePool')
    await page.waitForSelector('#toast')
    if (amxx) {
      await page.click('[data-section="plugins"]')
      for (const id of ['ultimate_sounds', 'statsx', 'votekick', 'nadedrop', 'frag16_admin']) {
        const input = page.locator('input[value="' + id + '"]')
        assert.ok(await input.isChecked())
        assert.ok(await input.isDisabled())
      }
      assert.equal(await page.isChecked('input[value="zombie_plague"]'), false)
      assert.equal(await page.locator('input[value="serverinfo"]').count(), 0)
      assert.equal(
        await page.evaluate(async () => {
          const { settings } = await window.frag16.snapshot()
          settings.amxx.plugins = ['ultimate_sounds']
          return window.frag16.save(settings).then(
            () => false,
            () => true
          )
        }),
        true
      )
      for (const id of ['welcome', 'zombie_plague']) {
        await page.check('input[value="' + id + '"]')
        await page.waitForSelector('input[value="welcome"]:enabled')
      }
      // Game modes exclude each other: turning on War3FT turns off Zombie Plague and back.
      for (const [on, off] of [
        ['war3ft', 'zombie_plague'],
        ['zombie_plague', 'war3ft']
      ] as const) {
        await page.check('input[value="' + on + '"]')
        await page.waitForSelector('input[value="welcome"]:enabled')
        assert.equal(await page.isChecked('input[value="' + off + '"]'), false)
        const { settings } = await page.evaluate(() => window.frag16.snapshot())
        assert.ok(settings.amxx.plugins.includes(on) && !settings.amxx.plugins.includes(off))
      }
      // War3FT's cog opens its settings in the list's place: a card for each XP choice, each drawing both climbs. A
      // choice saves at once, by click or arrow key; Escape goes back to the cog.
      const summary = '#pluginOptions .plugin-row:has(.cog[data-plugin="war3ft"]) .badge.value'
      assert.equal(await page.innerText(summary), 'XP: Quick, XP rate: Normal, Start level: 0')
      await page.click('.cog[data-plugin="war3ft"]')
      assert.equal(await page.isVisible('#pluginList'), false)
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'pluginBack')
      const card = (value: string) => `#pluginConfig .card[data-value="${value}"]`
      assert.equal(await page.getAttribute(card('quick'), 'aria-checked'), 'true')
      assert.equal(await page.locator(card('quick') + ' .climb .line').count(), 2)
      assert.equal(await page.innerText(card('saved') + ' .caption'), 'Level 10 after about 2,200 kills')
      const name = await page.locator(card('saved')).evaluate(node => {
        const named = (attribute: string) =>
          (node.getAttribute(attribute) ?? '')
            .split(' ')
            .map(id => document.getElementById(id)?.textContent)
            .join(' | ')
        return [named('aria-labelledby'), named('aria-describedby')]
      })
      assert.deepEqual(name, [
        'Saved',
        '6–32 XP a kill | Each race keeps its XP between maps, restarts and visits, for 31 days after a player was last here. | Level 10 after about 2,200 kills'
      ])
      await page.click(card('saved'))
      await page.waitForFunction(() =>
        window.frag16.snapshot().then(({ settings }) => settings.amxx.options.war3ft?.xp === 'saved')
      )
      await page.waitForSelector(card('saved') + '[aria-checked="true"]:enabled')
      await page.keyboard.press('ArrowLeft')
      await page.waitForFunction(() =>
        window.frag16.snapshot().then(({ settings }) => settings.amxx.options.war3ft?.xp === 'quick')
      )
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-value')), 'quick')
      await page.waitForSelector(card('quick') + '[aria-checked="true"]:enabled')
      await page.keyboard.press('ArrowRight')
      await page.waitForFunction(() =>
        window.frag16.snapshot().then(({ settings }) => settings.amxx.options.war3ft?.xp === 'saved')
      )
      const { settings } = await page.evaluate(() => window.frag16.snapshot())
      assert.deepEqual(settings.amxx.options.war3ft, { xp: 'saved', rate: 'normal', start: '0' })
      await page.waitForSelector(card('saved') + '[aria-checked="true"]:enabled')
      // The XP rate's cards have no chart. Double XP redraws the XP cards' climbs, and so does going back.
      assert.equal(await page.locator(card('double') + ' .climb').count(), 0)
      await page.click(card('double'))
      await page.waitForFunction(
        selector => document.querySelector(selector)?.textContent === 'Level 10 after about 1,100 kills',
        card('saved') + ' .caption'
      )
      assert.equal(await page.locator(card('saved') + ' .climb .line').count(), 2)
      await page.waitForSelector(card('double') + '[aria-checked="true"]:enabled')
      await page.click(card('normal'))
      await page.waitForFunction(
        selector => document.querySelector(selector)?.textContent === 'Level 10 after about 2,200 kills',
        card('saved') + ' .caption'
      )
      await page.waitForSelector(card('normal') + '[aria-checked="true"]:enabled')
      await page.focus(card('saved'))
      await page.keyboard.press('Escape')
      assert.equal(await page.isVisible('#pluginList'), true)
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-plugin')), 'war3ft')
      assert.equal(await page.innerText(summary), 'XP: Saved, XP rate: Normal, Start level: 0')
    }
    await page.click('[data-section="terminal"]')
    await page.reload()
    await page.waitForSelector('#name:not(:empty)')
    assert.equal(await page.innerText('#name'), 'Frag16 Server Test')
    assert.equal(await page.isChecked('#rotate'), true)
    if (amxx) {
      assert.equal(await page.isChecked('input[value="zombie_plague"]'), true)
      assert.equal(await page.isChecked('input[value="welcome"]'), true)
      assert.equal(
        await page.innerText('#pluginOptions .plugin-row:has(.cog[data-plugin="war3ft"]) .badge.value'),
        'XP: Saved, XP rate: Normal, Start level: 0'
      )
    }
    if (process.env.LIVE) {
      if (tray) await trayClick(app, 'start')
      else await page.click('#toggle')
      // The server allows 30 seconds for a cold engine launch.
      await page.waitForSelector('#status[data-status="Online"]', { timeout: 30000 })
      const current = async () => query(27057)
      assert.equal((await current())?.name, 'Frag16 Server Test')
      console.log('Online', await current())
      if (amxx) {
        await page.click('[data-section="plugins"]')
        assert.equal(await page.innerText('#amxxStatus'), 'Loaded')
        assert.equal(await page.isDisabled('input[value="zombie_plague"]'), true)
        assert.deepEqual(await page.evaluate(async () => (await window.frag16.snapshot()).state.unconfirmed), [])
        const fits = await page.locator('.plugin-list').evaluate(list => list.scrollHeight <= list.clientHeight)
        assert.ok(fits, 'All plugin rows should fit the default desktop window')
        const rejected = await page.evaluate(async () => {
          const { settings } = await window.frag16.snapshot()
          settings.amxx.plugins = ['ultimate_sounds', 'statsx', 'votekick', 'nadedrop', 'frag16_admin']
          return window.frag16.save(settings).then(
            () => false,
            () => true
          )
        })
        assert.equal(rejected, true)
        // Plugin settings wait for the server to stop, as the switches do.
        await page.click('.cog[data-plugin="war3ft"]')
        assert.equal(await page.isDisabled('#pluginConfig .card[data-value="quick"]'), true)
        assert.equal(await page.isVisible('#pluginConfig .option-head .lock'), true)
        assert.match(await page.innerText('#pluginHint'), /Stop the server/)
        await page.click('#pluginBack')
        await page.click('#inspectPlugins')
        // Zombie Plague brings 70 plugins of its own and pauses the game modes it is not running.
        await page.waitForFunction(() => document.querySelector('#logs')?.textContent.includes('77 plugins'))
        assert.doesNotMatch(await logText(), /bad load|stopped/)
      }
      await page.click('[data-section="general"]')
      await page.fill('#serverName', 'Frag16 Server Renamed')
      await page.click('#save')
      await page.waitForFunction(() => document.querySelector('#name')?.textContent === 'Frag16 Server Renamed')
      assert.equal((await current())?.name, 'Frag16 Server Renamed')
      console.log('Renamed')
      if (tray) {
        await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.minimize())
        await checkWindow(app, false)
        assert.equal((await current())?.name, 'Frag16 Server Renamed')
      }
      if (process.env.ROTATE) {
        for (let attempt = 0; attempt < 37; attempt++) {
          if ((await current())?.map === 'de_inferno') break
          await delay(2000)
        }
        assert.equal((await current())?.map, 'de_inferno')
        console.log('Rotation successful')
      }
      if (tray) {
        await checkWindow(app, false)
        // The independent UDP check can see the new map before Frag16 Server's next poll.
        const expected = process.env.ROTATE ? /Online.*de_inferno/ : /Online.*de_dust2/
        let summary = ''
        for (let attempt = 0; attempt < 20; attempt++) {
          summary = await app.evaluate(
            () => (globalThis as unknown as TrayScope).frag16Tray.current()?.items[1]?.label ?? ''
          )
          if (expected.test(summary)) break
          await delay(250)
        }
        assert.match(summary, expected)
        await trayClick(app, 'show')
        await checkWindow(app, true)
        if (process.env.ROTATE) assert.equal(await page.inputValue('#map'), 'de_inferno')
      }
      await page.selectOption('#map', 'cs_office')
      await page.waitForFunction(() => document.querySelector('#next')?.textContent?.includes('de_dust2'))
      assert.equal((await current())?.map, 'cs_office')
      console.log('Map changed')
      if (tray) await trayClick(app, 'stop')
      else await page.click('#toggle')
      await page.waitForSelector('#status[data-status="Offline"]')
      assert.equal(await current(), undefined)
      if (amxx) {
        const output = await logText()
        for (const name of ['Welcome plugin', 'Ultimate Sounds 1.7', 'StatsX', 'Zombie Plague 5.0.8']) {
          assert.ok(output.split('[Frag16] ' + name + ' ready').length >= 3)
        }
        await page.click('[data-section="plugins"]')
        await page.uncheck('input[value="welcome"]')
        await page.waitForSelector('input[value="welcome"]:enabled')
        await page.click('[data-section="terminal"]')
        await page.click('#clear')
        await page.click('#toggle')
        await page.waitForSelector('#status[data-status="Online"]')
        await page.waitForFunction(() =>
          /Frag16 Server admin.*running/.test(document.querySelector('#logs')?.textContent ?? '')
        )
        assert.doesNotMatch(await logText(), /Welcome plugin ready/)
        await page.click('#toggle')
        await page.waitForSelector('#status[data-status="Offline"]')
        await page.click('[data-section="plugins"]')
        await page.uncheck('input[value="zombie_plague"]')
        await page.waitForSelector('input[value="welcome"]:enabled')
        await page.click('[data-section="terminal"]')
        await page.click('#clear')
        await page.click('#toggle')
        await page.waitForSelector('#status[data-status="Online"]')
        await page.waitForFunction(() => document.querySelector('#logs')?.textContent.includes('6 plugins, 6 running'))
        assert.match(await logText(), /StatsX.*statsx\.amxx +running/)
        assert.match(await logText(), /Vote kick.*votekick\.amxx +running/)
        assert.match(await logText(), /Grenade drops.*nadedrop\.amxx +running/)
        assert.match(await logText(), /Admins.*frag16_admin\.amxx +running/)
        assert.match(await logText(), /Ultimate Sounds 1.7 ready/)
        assert.doesNotMatch(await logText(), /Zombie Plague 5.0.8 ready/)
        await page.click('#toggle')
        await page.waitForSelector('#status[data-status="Offline"]')
        console.log('Required and optional plugin restart checks passed')
      }
      // A click on Start or Stop opens the console with focus on its tab, and the button waits for the server.
      const consoleFocused = () =>
        page.evaluate(() => {
          const tab = document.querySelector('[data-section="terminal"]')
          return tab?.getAttribute('aria-selected') === 'true' && document.activeElement === tab
        })
      await page.click('[data-section="roster"]')
      await page.click('#toggle')
      assert.equal(await consoleFocused(), true)
      await page.waitForSelector('#status[data-status="Starting"]')
      assert.equal(await page.isDisabled('#toggle'), true)
      await page.waitForSelector('#status[data-status="Online"]', { timeout: 30000 })
      await page.click('[data-section="roster"]')
      await page.click('#toggle')
      assert.equal(await consoleFocused(), true)
      await page.waitForSelector('#status[data-status="Offline"]')
      console.log('Start and Stop open the console')
    }
    assert.deepEqual(errors, [])
    console.log('Desktop checks passed')
  } finally {
    if (app) await app.close()
    fs.rmSync(temp, { recursive: true, force: true })
  }
}
test().catch(error => {
  console.error(error)
  process.exitCode = 1
})
