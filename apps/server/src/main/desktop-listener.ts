import type { StartPlay } from './desktop-play.ts'
import { listenForPlay } from './direct.ts'
import { directContent } from './web-content.ts'

// If the UI exits unexpectedly, the listener must never outlive it.
process.once('disconnect', () => process.exit(0))
process.once('message', async (start: StartPlay) => {
  const { port, host, origin, gamePort, identity, folders } = start
  let state = start.current
  process.on('message', ({ current }: Pick<StartPlay, 'current'>) => {
    state = current
  })
  const content = directContent({ ...folders, running: () => state })
  try {
    await listenForPlay(port, host, origin, new Map([[gamePort, { content, sessions: new Set() }]]), identity, count =>
      process.send?.(count)
    )
    process.send?.('ready')
  } catch (error) {
    console.error('Cannot start WebTransport', error)
    process.exit(1)
  }
})
