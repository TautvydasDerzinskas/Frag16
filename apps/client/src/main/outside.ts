// Pages the window may open in the browser: frag16.com's own, and Frag16's repository on GitHub, where an update's
// installer and its release are (shared/updates.ts). Anything else opens nowhere.
import { repositoryLink } from "@frag16/protocol/releases";

/** `url` when the browser may open it; undefined otherwise. */
export function outsideLink(url: string): string | undefined {
  const repository = repositoryLink(url);
  if (repository) return repository;
  try {
    const { protocol: scheme, hostname } = new URL(url);
    return scheme === "https:" && (hostname === "frag16.com" || hostname.endsWith(".frag16.com")) ? url : undefined;
  } catch {
    return undefined;
  }
}
