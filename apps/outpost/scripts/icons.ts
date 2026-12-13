// Renders the app icon and the tray icons from the SVG sources. Run with `npm run icons`.
import fs from 'node:fs'
import path from 'node:path'
import { Resvg } from '@resvg/resvg-js'
import { isEntry } from './entry.ts'

const root = path.resolve(import.meta.dirname, '..')
const file = (name: string) => path.join(root, name)

function render(source: string, size: number, target: string): void {
  const renderer = new Resvg(source, { fitTo: { mode: 'width', value: size } })
  fs.writeFileSync(file(target), renderer.render().asPng())
}

export function renderIcons(): void {
  const mark = fs.readFileSync(file('src/assets/mark.svg'), 'utf8')
  const tray = fs.readFileSync(file('build/tray.svg'), 'utf8')
  const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="slate" x1="0" y1="0" x2="0.35" y2="1">
      <stop stop-color="#323d4d"/>
      <stop offset="1" stop-color="#0b1018"/>
    </linearGradient>
  </defs>
  <rect x="76" y="82" width="872" height="872" rx="200" fill="#121621" opacity=".22"/>
  <rect x="76" y="76" width="872" height="872" rx="200" fill="url(#slate)" stroke="#414957" stroke-width="5"/>
  ${mark.replace('<svg ', '<svg x="148" y="148" width="728" height="728" ')}
</svg>`
  render(icon, 1024, 'build/icon.png')
  render(icon, 64, 'src/assets/tray.png')
  render(tray, 18, 'src/assets/trayTemplate.png')
  render(tray, 36, 'src/assets/trayTemplate@2x.png')
}

if (isEntry(import.meta.url)) renderIcons()
