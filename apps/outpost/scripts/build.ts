// Builds the Electron app into dist/: main process and preload as CommonJS bundles (a sandboxed
// preload must be CommonJS), the renderer as one browser bundle, the SCSS as one stylesheet, and
// the static assets next to them.
import fs from 'node:fs'
import path from 'node:path'
import { build, type BuildOptions } from 'esbuild'
import * as sass from 'sass'
import { isEntry } from './entry.ts'

const root = path.resolve(import.meta.dirname, '..')
const from = (name: string) => path.join(root, name)
const dist = from('dist')
const ui = path.join(dist, 'ui')

const common: BuildOptions = { bundle: true, sourcemap: true, logLevel: 'warning', legalComments: 'none' }
// Electron 45 runs Node 22 and Chromium 140.
const node: BuildOptions = { ...common, platform: 'node', format: 'cjs', target: 'node22', external: ['electron'] }

export async function buildApp(): Promise<void> {
  fs.rmSync(dist, { recursive: true, force: true })
  fs.mkdirSync(ui, { recursive: true })
  await Promise.all([
    build({ ...node, entryPoints: [from('src/main/main.ts')], outfile: path.join(dist, 'main.cjs') }),
    build({ ...node, entryPoints: [from('src/preload/preload.ts')], outfile: path.join(dist, 'preload.cjs') }),
    build({ ...common, platform: 'browser', format: 'iife', target: 'chrome140',
      entryPoints: [from('src/renderer/main.ts')], outfile: path.join(ui, 'app.js') })
  ])
  const css = sass.compile(from('src/renderer/styles/app.scss'), {
    loadPaths: [from('node_modules')], style: 'compressed', sourceMap: false
  })
  fs.writeFileSync(path.join(ui, 'app.css'), css.css)
  for (const [source, target] of [
    ['src/renderer/index.html', 'ui/index.html'],
    ['src/assets/mark.svg', 'ui/mark.svg'],
    ['src/assets/tray.png', 'tray.png'],
    ['src/assets/trayTemplate.png', 'trayTemplate.png'],
    ['src/assets/trayTemplate@2x.png', 'trayTemplate@2x.png']
  ] as const) fs.copyFileSync(from(source), path.join(dist, target))
}

if (isEntry(import.meta.url)) await buildApp()
