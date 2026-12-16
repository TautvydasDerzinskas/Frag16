// Each running game owns a separate key. A page may connect from the origin that requested
// its ticket, including an HTTPS reverse proxy on a different port from the game services.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export function playOrigin(value: string) {
  try {
    const url = new URL(value)
    return (
      url.origin === value &&
      (url.protocol === 'https:' ||
        (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
    )
  } catch {
    return false
  }
}

export function localAccess() {
  const key = randomBytes(32)
  const sign = (origin: string, expires: string) => createHmac('sha256', key).update(`${expires} ${origin}`).digest()
  return {
    issue(origin: string, now = Date.now()) {
      if (!playOrigin(origin)) return undefined
      const expires = String(now + 60000)
      return expires + '.' + sign(origin, expires).toString('hex')
    },
    accepts(origin: string, ticket: string, now = Date.now()) {
      const match = /^(\d{13})\.([a-f0-9]{64})$/.exec(ticket)
      return (
        !!match && Number(match[1]) > now && timingSafeEqual(sign(origin, match[1]!), Buffer.from(match[2]!, 'hex'))
      )
    }
  }
}
