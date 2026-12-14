// The preload's API (src/preload/preload.ts), on every page of the window.
import type { ClientApi } from "../shared/api";

declare global {
  interface Window {
    frag16: ClientApi;
  }
}
