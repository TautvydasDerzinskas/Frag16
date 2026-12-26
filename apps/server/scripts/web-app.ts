// One installable control panel for a Docker container. Every address of its page links back to its root, including under a proxy.
import fs from 'node:fs'
import path from 'node:path'
import { appIcon } from './icons.ts'

const theme = '#09090b'
const manifest = 'manifest.webmanifest'
const touchIcon = 'apple-touch-icon.png'

export function installLinks(root: string): string {
  return `<link rel="manifest" href="${root}${manifest}" crossorigin="use-credentials">
  <link rel="apple-touch-icon" sizes="180x180" href="${root}${touchIcon}">
  <meta name="theme-color" content="${theme}">
  <link rel="icon" href="mark.svg" type="image/svg+xml">
  <title>`
}

export function writeWebApp(folder: string): void {
  function icon(size: number, purpose: 'any' | 'maskable') {
    const src = `icon-${size}${purpose === 'maskable' ? '-maskable' : ''}.png`
    fs.writeFileSync(path.join(folder, src), appIcon(size, purpose === 'maskable'))
    return { src, sizes: `${size}x${size}`, type: 'image/png', purpose }
  }
  // The default app ID is the resolved start URL, keeping separate proxy paths on one host distinct.
  const app = {
    name: 'Frag16 Self-hosted Server',
    short_name: 'Frag16 Server',
    description: 'Manage your self-hosted Counter-Strike 1.6 servers.',
    start_url: './',
    scope: './',
    display: 'standalone',
    theme_color: theme,
    background_color: theme,
    icons: [icon(192, 'any'), icon(512, 'any'), icon(512, 'maskable')]
  }
  fs.writeFileSync(path.join(folder, touchIcon), appIcon(180, true))
  fs.writeFileSync(path.join(folder, manifest), JSON.stringify(app, null, 2) + '\n')
}
