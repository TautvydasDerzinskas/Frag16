// Renders the app icon and the tray icons from the SVG sources. Run with `npm run icons`.
import fs from 'node:fs'
import path from 'node:path'
import { Resvg } from '@resvg/resvg-js'
import { isEntry } from './entry.ts'

const root = path.resolve(import.meta.dirname, '..')
const file = (name: string) => path.join(root, name)

function png(source: string, size: number): Buffer {
  const renderer = new Resvg(source, { fitTo: { mode: 'width', value: size } })
  return renderer.render().asPng()
}

/** Use the full canvas for launchers that crop the icon to their own shape. */
export function appIcon(size: number, maskable = false): Buffer {
  const mark = fs.readFileSync(file('src/assets/mark.svg'), 'utf8')
  const background = maskable
    ? '<rect width="1024" height="1024" fill="url(#olive)"/>'
    : `<rect x="76" y="82" width="872" height="872" rx="200" fill="#1a1e16" opacity=".3"/>
  <rect x="76" y="76" width="872" height="872" rx="200" fill="url(#olive)" stroke="#596650" stroke-width="5"/>`
  const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="olive" x1="0" y1="0" x2="0" y2="1">
      <stop stop-color="#3a4332"/>
      <stop offset="1" stop-color="#2a3024"/>
    </linearGradient>
  </defs>
  ${background}
  ${mark.replace('<svg ', '<svg x="148" y="148" width="728" height="728" ')}
</svg>`
  return png(icon, size)
}

export function renderIcons(): void {
  const tray = fs.readFileSync(file('build/tray.svg'), 'utf8')
  fs.writeFileSync(file('build/icon.png'), appIcon(1024))
  fs.writeFileSync(file('src/assets/tray.png'), appIcon(64))
  fs.writeFileSync(file('src/assets/trayTemplate.png'), png(tray, 18))
  fs.writeFileSync(file('src/assets/trayTemplate@2x.png'), png(tray, 36))
}

if (isEntry(import.meta.url)) renderIcons()
