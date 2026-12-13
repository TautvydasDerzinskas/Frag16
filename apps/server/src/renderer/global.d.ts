import type { Frag16Api } from '../shared/types.ts'

declare global {
  interface Window {
    /** The API the sandboxed preload exposes (src/preload/preload.ts). */
    frag16: Frag16Api
  }
}
