// Electron's V8 sandbox cannot accept libquiche's native buffers. A local Node child owns QUIC and
// the loopback UDP socket. Only the server snapshot and session count cross the IPC channel.
import { fork } from 'node:child_process'
import { join } from 'node:path'
import type { Identity } from './certificate.ts'
import type { PlayContext, PlayServer } from '../web/play.ts'

export type StartPlay = {
  identity: Identity
  port: number
  host: string
  origin: string
  gamePort: number
  folders: Omit<PlayContext, 'running'>
  current: PlayServer | null
}

export async function desktopPlay(
  port: number,
  host: string,
  origin: string,
  gamePort: number,
  context: PlayContext,
  identity: Identity
) {
  const { running, ...folders } = context
  const child = fork(join(folders.dir, 'listener.cjs'), [], {
    execPath: join(folders.dir, process.platform === 'win32' ? 'node.exe' : 'node'),
    execArgv: [],
    windowsHide: true,
    stdio: ['ignore', 'inherit', 'inherit', 'ipc']
  })
  let alive = true
  let active = 0
  let timer: ReturnType<typeof setInterval> | undefined
  const exited = new Promise<void>(resolve => {
    child.once('close', () => {
      alive = false
      clearInterval(timer)
      resolve()
    })
  })
  async function close() {
    clearInterval(timer)
    if (alive) child.kill()
    await exited
  }
  try {
    const current = running()
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('Web play startup timed out')), 15000)
      child.on('error', error => {
        clearTimeout(timeout)
        reject(error)
      })
      child.on('message', message => {
        if (message === 'ready') {
          clearTimeout(timeout)
          resolve()
        }
        if (typeof message === 'number') active = message
      })
      void exited.then(() => {
        clearTimeout(timeout)
        reject(Error('Web play listener exited'))
      })
      child.send({ port, host, origin, gamePort, identity, folders, current } satisfies StartPlay)
    })
    let previous = JSON.stringify(current)
    timer = setInterval(() => {
      const state = running()
      const value = JSON.stringify(state)
      if (value === previous || !child.connected) return
      previous = value
      child.send({ current: state })
    }, 500).unref()
    return {
      get active() {
        return active
      },
      get alive() {
        return alive
      },
      close
    }
  } catch (error) {
    await close()
    throw error
  }
}
