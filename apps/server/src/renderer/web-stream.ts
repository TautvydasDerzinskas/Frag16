// A stream of server news (Server-Sent Events) that closes while its tab is hidden and opens again after. A browser
// holds at most six connections to one address over HTTP/1.1, and every open tab of the page takes two for its streams:
// three forgotten tabs would leave none for the page itself.
export type Stream = { close(): void }

export type StreamOptions = {
  /** What each topic's news does. */
  topics: Readonly<Record<string, (data: unknown) => void>>
  /** The stream is open again after a break, in which news may have been missed. */
  again(): void
  /** Called with each connection as it's made. */
  connected?(events: EventSource): void
}

export function openStream(url: string, { topics, again, connected }: StreamOptions): Stream {
  let events: EventSource | undefined
  let opened = false
  const open = () => {
    if (events) return
    events = new EventSource(url)
    connected?.(events)
    events.addEventListener('open', () => {
      if (opened) again()
      opened = true
    })
    for (const [topic, take] of Object.entries(topics))
      events.addEventListener(topic, event => take(JSON.parse((event as MessageEvent<string>).data)))
  }
  const shut = () => {
    events?.close()
    events = undefined
  }
  const follow = () => (document.hidden ? shut() : open())
  document.addEventListener('visibilitychange', follow)
  follow()
  return {
    close() {
      document.removeEventListener('visibilitychange', follow)
      shut()
    }
  }
}
