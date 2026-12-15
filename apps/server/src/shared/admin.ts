// The Docker control page's private HTTP contract, separate from the desktop IPC channels.
import * as z from 'zod/mini'

export const MIN_PASSWORD = 12
const password = z.string().check(z.maxLength(256))
const next = password.check(z.refine(value => value.trim().length >= MIN_PASSWORD))
export const adminRequest = z.discriminatedUnion('action', [
  z.object({ action: z.literal('status') }),
  z.object({ action: z.literal('setup'), code: z.string().check(z.maxLength(64)), next }),
  z.object({ action: z.literal('change'), password, next }),
  z.object({ action: z.literal('remove'), password }),
  z.object({ action: z.literal('logout') }),
  z.object({ action: z.literal('challenge') }),
  z.object({
    action: z.literal('login'),
    id: z.string().check(z.maxLength(64)),
    picks: z.array(z.int().check(z.gte(0), z.lte(7))).check(z.length(2)),
    password
  })
])
export type AdminRequest = z.infer<typeof adminRequest>
export const challengeSchema = z.object({
  id: z.string(),
  prompt: z.tuple([z.string(), z.string()]),
  images: z.array(z.string().check(z.startsWith('data:image/png;base64,'))).check(z.length(8))
})
export type Challenge = z.infer<typeof challengeSchema>
