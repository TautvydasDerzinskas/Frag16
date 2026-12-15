import type { MapPackStatus } from '../shared/types.ts'
import { $ } from './dom.ts'

export function packLabel({ version, available, pending, downloading }: MapPackStatus): string {
  if (downloading) return 'Downloading and verifying maps…'
  const parts = [version ? `v${version} installed` : 'No verified version']
  if (available) parts.push(`v${available} available`)
  if (pending) parts.push('Restart to use the new files')
  return parts.join(' · ')
}

export function renderPack(status: MapPackStatus): void {
  $('#mapPackState').textContent = packLabel(status)
  const button = $<HTMLButtonElement>('#refreshMaps')
  button.disabled = status.downloading
  button.classList.toggle('primary', !!status.available)
  button.textContent = status.downloading ? 'Fetching…' : status.available ? 'Update maps' : 'Re-fetch maps'
}
