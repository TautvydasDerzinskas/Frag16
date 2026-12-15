// Shared by the build's pinned download and the server's manual refresh.
import { execFile as execFileCallback } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { PACK_STAMP } from './client-files.ts'
import { tar } from './runtime.ts'

const execFile = promisify(execFileCallback)

/** A release of the pack: its archive, and the size and SHA-256 that archive must have. */
export type PackRelease = { version: string; url: string; size: number; sha256: string }

/** The release this build ships. A new release of the pack is a new pin here, and its maps in packages/protocol. */
export const MAP_PACK: PackRelease = {
  version: '1.2.2',
  url: 'https://github.com/TautvydasDerzinskas/frag16-maps/releases/download/v1.2.2/frag16-maps-1.2.2.tar.gz',
  size: 119_444_647,
  sha256: '4e07c9cb8c328d260baef9e8e665fe09d85d2c23b9bc7648e89388542dbf08d7'
}

export function checkDigest(size: number, digest: string, release: PackRelease): void {
  if (size !== release.size) throw Error(`The map pack's archive is ${size} bytes, not the ${release.size} expected.`)
  if (digest !== release.sha256) throw Error(`The map pack's archive has SHA-256 ${digest}, not the one expected.`)
}

export function checkArchive(data: Uint8Array, release: PackRelease = MAP_PACK): void {
  checkDigest(data.length, createHash('sha256').update(data).digest('hex'), release)
}

/** Extract a verified archive into a new, empty folder. */
export async function unpack(file: string, folder: string, release: PackRelease, signal?: AbortSignal): Promise<void> {
  fs.mkdirSync(folder)
  await execFile(tar, ['-xzf', file, '-C', folder], { windowsHide: true, signal })
  fs.writeFileSync(path.join(folder, PACK_STAMP), release.sha256 + '\n', { flag: 'wx' })
}
