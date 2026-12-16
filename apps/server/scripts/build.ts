// Builds the Electron app into dist/: main process and preload as CommonJS bundles (a sandboxed
// preload must be CommonJS), the renderer as one browser bundle, the SCSS as one stylesheet, and
// the static assets next to them. `--web` builds the Docker image's web server and page into dist-web/ instead.
import fs from 'node:fs'
import path from 'node:path'
import { build, type BuildOptions } from 'esbuild'
import * as sass from 'sass'
import { isEntry } from './entry.ts'
import { installLinks, writeWebApp } from './web-app.ts'

const root = path.resolve(import.meta.dirname, '..')
const from = (name: string) => path.join(root, name)
const dist = from('dist')
const ui = path.join(dist, 'ui')

const common: BuildOptions = { bundle: true, sourcemap: true, logLevel: 'warning', legalComments: 'none' }
/** The title bar's festive mark (src/renderer/festive.ts), its own small script so the page can run it before the
 * first paint while app.js stays deferred. */
const festive = (target: BuildOptions['target'], outfile: string) =>
  build({
    ...common,
    platform: 'browser',
    format: 'iife',
    target,
    minify: true,
    entryPoints: [from('src/renderer/festive.ts')],
    outfile
  })
/** The browsers the Docker image's page supports. */
const BROWSERS = ['chrome120', 'firefox120', 'safari17']
// Electron 45 runs Node 22 and Chromium 140.
const node: BuildOptions = {
  ...common,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron', '@fails-components/*']
}

// The public host is shared by Electron and Docker. It needs no page, client download or engine builds.
async function directHost(out: string) {
  const dir = path.join(out, 'direct')
  fs.mkdirSync(dir, { recursive: true })
  fs.copyFileSync(from('../../packages/content/data/base-files.txt'), path.join(dir, 'base-files.txt'))
  await build({
    ...node,
    entryPoints: [from('../play/src/server/directWorker.ts')],
    outfile: path.join(dir, 'host.cjs'),
    alias: {
      '@frag16/content/node': from('../../packages/content/src/node.ts'),
      '@frag16/protocol': from('../../packages/protocol/src/index.ts'),
      zod: from('node_modules/zod')
    },
    legalComments: 'linked'
  })
}

export async function buildApp(): Promise<void> {
  fs.rmSync(dist, { recursive: true, force: true })
  fs.mkdirSync(ui, { recursive: true })
  await Promise.all([
    directHost(dist),
    build({
      ...node,
      entryPoints: [from('src/main/desktop-listener.ts')],
      outfile: path.join(dist, 'direct', 'listener.cjs')
    }),
    build({ ...node, entryPoints: [from('src/main/main.ts')], outfile: path.join(dist, 'main.cjs') }),
    build({ ...node, entryPoints: [from('src/preload/preload.ts')], outfile: path.join(dist, 'preload.cjs') }),
    build({
      ...common,
      platform: 'browser',
      format: 'iife',
      target: 'chrome140',
      entryPoints: [from('src/renderer/main.ts')],
      outfile: path.join(ui, 'app.js')
    }),
    festive('chrome140', path.join(ui, 'festive.js'))
  ])
  // Ship the same standalone Node runtime used for this platform's build, with its licence.
  const runtime = path.join(dist, 'direct')
  const win = process.platform === 'win32'
  fs.copyFileSync(process.execPath, path.join(runtime, win ? 'node.exe' : 'node'))
  const license = path.resolve(path.dirname(process.execPath), win ? '.' : '..', 'LICENSE')
  if (fs.existsSync(license)) fs.copyFileSync(license, path.join(runtime, 'NODE-LICENSE.txt'))
  else if (process.env.CI)
    throw Error('Use an official Node distribution with its LICENSE file to package the desktop listener.')
  fs.writeFileSync(path.join(ui, 'app.css'), stylesheet())
  for (const [source, target] of [
    ['src/renderer/index.html', 'ui/index.html'],
    ['src/assets/mark.svg', 'ui/mark.svg'],
    ['src/assets/tray.png', 'tray.png'],
    ['src/assets/trayTemplate.png', 'trayTemplate.png'],
    ['src/assets/trayTemplate@2x.png', 'trayTemplate@2x.png']
  ] as const)
    fs.copyFileSync(from(source), path.join(dist, target))
}

function stylesheet(): string {
  return sass.compile(from('src/renderer/styles/app.scss'), {
    loadPaths: [from('node_modules')],
    style: 'compressed',
    sourceMap: false
  }).css
}

/** The desktop page's markup, allowed to reach the server it came from (the browser's calls go there over HTTP), with
 * Frag16 Server's mark as the tab icon, laid out for the width of a phone it's opened on. */
export function webPage(html: string): string {
  const page = html.replace("connect-src 'none'", "connect-src 'self'")
  if (page === html) throw Error("index.html's Content-Security-Policy has no connect-src 'none' to open.")
  return page
    .replace(
      '<meta http-equiv',
      '<meta name="viewport" content="width=device-width, initial-scale=1">\n  <meta http-equiv'
    )
    .replace('<title>', installLinks('../../'))
}

/**
 * The list page (list.html) with what it shares with a server's page: the blocks of index.html between
 * `<!-- shared:name -->` and `<!-- /shared:name -->` (the icons and the updates drawer), each in place of the list's
 * `<!-- shared:name -->`.
 */
export function listPage(list: string, index: string): string {
  const page = list.replace('<title>', installLinks('./'))
  return page.replace(/<!-- shared:([a-z]+) -->/g, (_marker, name: string) => {
    const start = `<!-- shared:${name} -->`
    const end = `<!-- /shared:${name} -->`
    const from = index.indexOf(start)
    const to = index.indexOf(end)
    if (from < 0 || to < from) throw Error(`index.html has no shared ${name} block for list.html.`)
    return index.slice(from + start.length, to).trim()
  })
}

/** The Docker image's web server (dist-web/web.cjs) and the pages it serves (dist-web/web/): the list of servers and
 * each server's own. */
export async function buildWeb(): Promise<void> {
  const out = from('dist-web')
  const page = path.join(out, 'web')
  fs.rmSync(out, { recursive: true, force: true })
  fs.mkdirSync(page, { recursive: true })
  await Promise.all([
    directHost(out),
    build({
      ...common,
      platform: 'node',
      format: 'cjs',
      target: 'node24',
      external: ['@resvg/resvg-js', '@fails-components/*'],
      entryPoints: [from('src/web/main.ts')],
      outfile: path.join(out, 'web.cjs')
    }),
    build({
      ...common,
      platform: 'browser',
      format: 'iife',
      target: BROWSERS,
      entryPoints: [from('src/renderer/web.ts')],
      outfile: path.join(page, 'app.js')
    }),
    build({
      ...common,
      platform: 'browser',
      format: 'iife',
      target: BROWSERS,
      entryPoints: [from('src/renderer/list/main.ts')],
      outfile: path.join(page, 'list.js')
    }),
    build({
      ...common,
      platform: 'browser',
      format: 'iife',
      target: BROWSERS,
      entryPoints: [from('src/renderer/login.ts')],
      outfile: path.join(page, 'login.js')
    }),
    festive(BROWSERS, path.join(page, 'festive.js'))
  ])
  fs.writeFileSync(path.join(page, 'app.css'), stylesheet())
  const index = fs.readFileSync(from('src/renderer/index.html'), 'utf8')
  fs.writeFileSync(path.join(page, 'index.html'), webPage(index))
  fs.writeFileSync(
    path.join(page, 'list.html'),
    listPage(fs.readFileSync(from('src/renderer/list.html'), 'utf8'), index)
  )
  fs.copyFileSync(from('src/assets/mark.svg'), path.join(page, 'mark.svg'))
  fs.copyFileSync(from('src/renderer/login.html'), path.join(page, 'login.html'))
  writeWebApp(page)
}

if (isEntry(import.meta.url)) await (process.argv.includes('--web') ? buildWeb() : buildApp())
