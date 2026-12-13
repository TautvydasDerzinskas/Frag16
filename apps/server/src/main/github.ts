// Frag16 Server's releases from GitHub's API: GET /repos/{owner}/{repo}/releases answers anyone, without signing in,
// with the published releases (drafts stay hidden), newest first. Each one's notes are the Markdown semantic-release
// wrote (changelog.ts).
import { newestFirst, parseRelease, type Release, releaseVersion } from '../shared/releases.ts'
import { notesFromChangelog } from './changelog.ts'

/** The ten newest releases are plenty: What's new shows five as new at most. */
export const GITHUB_RELEASES = 'https://api.github.com/repos/TautvydasDerzinskas/Frag16/releases?per_page=10'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** One release from GitHub, or null for a draft, a pre-release, or one that doesn't say what it is. */
function releaseFrom(item: unknown): Release | null {
  if (!isRecord(item) || item.draft === true || item.prerelease === true) return null
  const name = typeof item.name === 'string' ? item.name.trim() : ''
  return parseRelease({
    version: item.tag_name,
    publishedAt: typeof item.published_at === 'string' ? Date.parse(item.published_at) : null,
    url: item.html_url,
    // semantic-release names a release after its tag, which says nothing more.
    title: name && !releaseVersion(name) ? name.slice(0, 120) : null,
    notes: typeof item.body === 'string' ? notesFromChangelog(item.body) : [],
    assets: Array.isArray(item.assets)
      ? item.assets.map(asset => (isRecord(asset) ? { name: asset.name, url: asset.browser_download_url } : null))
      : []
  })
}

/** The releases in GitHub's answer, newest first; null when the answer isn't a list of releases. */
export function releasesFromGitHub(data: unknown): Release[] | null {
  if (!Array.isArray(data)) return null
  return newestFirst(data.flatMap(item => releaseFrom(item) ?? []))
}
