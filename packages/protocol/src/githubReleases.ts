// Frag16's releases from GitHub's API: GET /repos/{owner}/{repo}/releases answers anyone, without signing in, with the
// published releases (drafts stay hidden), newest first. Each one's notes are the Markdown semantic-release wrote
// (changelog.ts). Both desktop apps ask from their main process; their windows never reach GitHub.
import { notesFromChangelog } from "./changelog.ts";
import { newestFirst, parseRelease, type Release, releaseVersion } from "./releases.ts";

/** The ten newest releases are plenty: What's new shows five as new at most. */
export const GITHUB_RELEASES = "https://api.github.com/repos/TautvydasDerzinskas/Frag16/releases?per_page=10";
/** How long it waits for GitHub before it calls the check failed, in milliseconds. */
export const TIMEOUT = 10_000;
/** Bigger than any answer for ten releases. */
const MAX_ANSWER = 2 * 1024 * 1024;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** One release from GitHub, or null for a draft, a pre-release, or one that doesn't say what it is. */
function releaseFrom(item: unknown): Release | null {
  if (!isRecord(item) || item.draft === true || item.prerelease === true) return null;
  const name = typeof item.name === "string" ? item.name.trim() : "";
  return parseRelease({
    version: item.tag_name,
    publishedAt: typeof item.published_at === "string" ? Date.parse(item.published_at) : null,
    url: item.html_url,
    // semantic-release names a release after its tag, which says nothing more.
    title: name && !releaseVersion(name) ? name.slice(0, 120) : null,
    notes: typeof item.body === "string" ? notesFromChangelog(item.body) : [],
    assets: Array.isArray(item.assets)
      ? item.assets.map((asset) => (isRecord(asset) ? { name: asset.name, url: asset.browser_download_url } : null))
      : [],
  });
}

/** The releases in GitHub's answer, newest first; null when the answer isn't a list of releases. */
export function releasesFromGitHub(data: unknown): Release[] | null {
  if (!Array.isArray(data)) return null;
  return newestFirst(data.flatMap((item) => releaseFrom(item) ?? []));
}

/** What GitHub said: releases, nothing new since the tag sent, or nothing usable. */
export type Answer =
  | { kind: "releases"; releases: Release[]; etag: string | null }
  | { kind: "unchanged" }
  | { kind: "failed" };

/**
 * Asks GitHub for the releases, as `userAgent` (GitHub turns away requests without one), sending the last answer's
 * `etag` so an unchanged list costs nothing. Any failure, from no network to an answer that isn't releases, is
 * `failed`.
 */
export async function askGitHub(
  url: string,
  {
    userAgent,
    etag,
    fetcher = fetch,
    timeout = TIMEOUT,
  }: { userAgent: string; etag: string | null; fetcher?: typeof fetch; timeout?: number },
): Promise<Answer> {
  try {
    const response = await fetcher(url, {
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": userAgent,
        ...(etag ? { "If-None-Match": etag } : {}),
      },
      signal: AbortSignal.timeout(timeout),
    });
    if (response.status === 304) return { kind: "unchanged" };
    if (response.status !== 200) return { kind: "failed" };
    const body = await response.text();
    const releases = body.length <= MAX_ANSWER ? releasesFromGitHub(JSON.parse(body)) : null;
    return releases ? { kind: "releases", releases, etag: response.headers.get("etag") } : { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}
