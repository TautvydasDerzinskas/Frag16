// Map indexing and hashing can take seconds on a mounted volume. Keep them off the shared QUIC event loop.
import { Worker } from 'node:worker_threads'
import { join } from 'node:path'
import type { PlayContext } from '../web/play.ts'

type Reply =
  | { kind: 'file'; file: string }
  | { kind: 'json'; body: unknown }
  | { kind: 'bytes'; data: Uint8Array }
  | { kind: 'missing' }

export function directContent({ running, ...folders }: PlayContext) {
  const pending = new Map<number, (value: Reply) => void>()
  let next = 0
  let worker: Worker | undefined
  let stopped = false
  function start() {
    const thread = new Worker(join(folders.dir, 'host.cjs'), { workerData: folders })
    thread.on('message', ({ id, result }: { id: number; result: Reply }) => {
      pending.get(id)?.(result)
      pending.delete(id)
    })
    thread.on('error', error => console.error('Web play content error', error))
    thread.on('exit', () => {
      worker = undefined
      for (const resolve of pending.values()) resolve({ kind: 'missing' })
      pending.clear()
    })
    return thread
  }
  async function request(path: string, search: string): Promise<Reply> {
    const server = running()
    if (stopped || !server) return { kind: 'missing' }
    if (path === 'server.json') return { kind: 'json', body: server }
    if (!path.startsWith('content/')) return { kind: 'missing' }
    worker ??= start()
    const id = ++next
    worker.postMessage({ id, path, search, server }, [])
    return new Promise(resolve => pending.set(id, resolve))
  }
  return Object.assign(request, {
    close: async () => {
      stopped = true
      await worker?.terminate()
    }
  })
}
export type Content = ReturnType<typeof directContent>
