import 'reflect-metadata'
import { X509CertificateGenerator, SubjectAlternativeNameExtension } from '@peculiar/x509'
import { randomBytes } from 'node:crypto'

const DAY = 86400000
export type Identity = { cert: string; privKey: string; fingerprint: string; expires: number }

/** Browsers accept pinned P-256 certificates for at most 14 days. Allow for a little clock skew. */
export async function identity(start: number): Promise<Identity> {
  const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const expires = start + 13 * DAY
  const leaf = await X509CertificateGenerator.createSelfSigned({
    serialNumber: randomBytes(16).toString('hex'),
    name: 'CN=Frag16',
    // WebKit requires a SAN even when the certificate is authenticated by its hash.
    extensions: [new SubjectAlternativeNameExtension([{ type: 'ip', value: '127.0.0.1' }])],
    notBefore: new Date(start - 3600000),
    notAfter: new Date(expires),
    signingAlgorithm: { name: 'ECDSA', hash: 'SHA-256' },
    keys
  })
  const key = Buffer.from(await crypto.subtle.exportKey('pkcs8', keys.privateKey)).toString('base64')
  return {
    cert: leaf.toString('pem'),
    privKey: `-----BEGIN PRIVATE KEY-----\n${key.match(/.{1,64}/g)?.join('\n')}\n-----END PRIVATE KEY-----\n`,
    fingerprint: Buffer.from(await leaf.getThumbprint('SHA-256')).toString('hex'),
    expires
  }
}

/** Announce both pins throughout the overlap so a cached listing still works after a switch. */
export async function certificates(now: number, previous?: Identity) {
  const current = previous && previous.expires > now + 3 * DAY ? previous : await identity(now)
  const next = await identity(current.expires - 3 * DAY)
  return { current, next, fingerprints: [current.fingerprint, next.fingerprint] }
}

export function rotationDue(current: Identity, active: number, now: number) {
  return now >= current.expires - (active ? DAY : 3 * DAY)
}
