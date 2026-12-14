// Frag16's releases, as its GitHub repository lists them, and what an install makes of them: whether a newer release
// is out, and which releases its user hasn't seen yet. Both desktop apps ship on every release: Frag16 Server
// (apps/server) and the game client (apps/client). Pure: each app's main process asks GitHub (githubReleases.ts) and
// remembers what was seen, and its window shows the result. No dependencies, so Frag16 Server's Node tests and its
// image build read this file as it is; what comes from GitHub or from disk is checked here by hand.

/** Frag16's repository on GitHub. */
export const REPOSITORY = "https://github.com/TautvydasDerzinskas/Frag16";
/** The page with every release. */
export const RELEASES_PAGE = `${REPOSITORY}/releases`;
/** The most releases kept. */
export const FEED_LIMIT = 20;
/** The most releases shown as new at once, so someone who skipped many isn't handed every fix since. */
export const NEW_LIMIT = 5;

// Versions

const PART = "(0|[1-9]\\d{0,5})";
const VERSION = new RegExp(`^v?${PART}\\.${PART}\\.${PART}$`);

export type VersionParts = readonly [major: number, minor: number, patch: number];

/** "1.2.3" or "v1.2.3" as numbers; null for anything else, such as a local build's "dev". */
export function parseVersion(text: string): VersionParts | null {
  const match = VERSION.exec(text.trim());
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

/**
 * The release an install runs, as x.y.z; null for a build that isn't a release: a local Docker build says "dev",
 * and the desktop app's package.json holds 0.0.0 until CI sets the release's version.
 */
export function releaseVersion(text: string | null | undefined): string | null {
  const parts = text ? parseVersion(text) : null;
  return parts && parts.some((part) => part > 0) ? parts.join(".") : null;
}

/** Negative when `a` is older than `b`, 0 when they're the same, positive when newer. A non-version sorts first. */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a) ?? [-1, -1, -1];
  const right = parseVersion(b) ?? [-1, -1, -1];
  for (let i = 0; i < 3; i++) if (left[i] !== right[i]) return (left[i] ?? 0) - (right[i] ?? 0);
  return 0;
}

// Releases

/** semantic-release's sections, in the order What's new shows them. */
export const NOTE_KINDS = ["breaking", "feature", "performance", "fix", "revert"] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];

/** One change in a release: a commit, as semantic-release lists it. */
export type ReleaseNote = {
  kind: NoteKind;
  /** The commit's scope, such as "play". */
  scope: string | null;
  text: string;
  /** Its pull request, or else its commit. */
  url: string | null;
};

/** A file on a release: the desktop installers. */
export type ReleaseAsset = { name: string; url: string };

export type Release = {
  version: string;
  /** When it was published, in milliseconds. */
  publishedAt: number;
  /** Its page on GitHub. */
  url: string;
  /** A headline written for it, when its name on GitHub is more than its version. */
  title: string | null;
  notes: ReleaseNote[];
  assets: ReleaseAsset[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Trimmed text of 1 to `max` characters, or null. */
function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= max ? trimmed : null;
}

/**
 * A link into Frag16's repository on GitHub (a release, a download, a pull request, a commit), or null for anything
 * else: the desktop app opens these in the browser, so nothing else may get there.
 */
export function repositoryLink(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 500) return null;
  try {
    const url = new URL(value);
    const ours = url.protocol === "https:" && url.host === "github.com" && !url.username && !url.password;
    return ours && url.pathname.startsWith(new URL(REPOSITORY).pathname + "/") ? url.href : null;
  } catch {
    return null;
  }
}

/** A note as this app keeps it, or null when it isn't one. */
export function parseNote(value: unknown): ReleaseNote | null {
  if (!isRecord(value) || !NOTE_KINDS.includes(value.kind as NoteKind)) return null;
  const words = text(value.text, 500);
  if (!words) return null;
  return { kind: value.kind as NoteKind, scope: text(value.scope, 40), text: words, url: repositoryLink(value.url) };
}

/** A release as this app keeps it, or null when it isn't one. A note or a file that isn't one is left out. */
export function parseRelease(value: unknown): Release | null {
  if (!isRecord(value)) return null;
  const version = typeof value.version === "string" ? releaseVersion(value.version) : null;
  const url = repositoryLink(value.url);
  const { publishedAt } = value;
  if (!version || !url || typeof publishedAt !== "number" || !Number.isFinite(publishedAt) || publishedAt < 0)
    return null;
  const notes = Array.isArray(value.notes) ? value.notes.slice(0, 100).flatMap((note) => parseNote(note) ?? []) : [];
  const assets = Array.isArray(value.assets)
    ? value.assets.slice(0, 20).flatMap((asset) => {
        const name = isRecord(asset) ? text(asset.name, 100) : null;
        const link = isRecord(asset) ? repositoryLink(asset.url) : null;
        return name && link ? [{ name, url: link }] : [];
      })
    : [];
  return { version, publishedAt, url, title: text(value.title, 120), notes, assets };
}

/** Newest first, each version once, at most FEED_LIMIT. */
export function newestFirst(releases: readonly Release[]): Release[] {
  const versions = new Set<string>();
  return [...releases]
    .sort((a, b) => compareVersions(b.version, a.version))
    .filter((release) => {
      if (versions.has(release.version)) return false;
      versions.add(release.version);
      return true;
    })
    .slice(0, FEED_LIMIT);
}

// What an install makes of them

/** Whether a newer release is out. Unknown is a check that couldn't be made, never an up-to-date one. */
export type UpdateCheck =
  | { status: "current"; latest: string }
  | { status: "available"; latest: string; release: Release; behind: number }
  | {
      status: "unknown";
      /** A build that isn't a release has no version to compare; otherwise there were no releases to compare with. */
      reason: "development" | "unreachable";
    };

const newestOf = (releases: readonly Release[] | null): Release | undefined =>
  releases?.reduce<Release | undefined>(
    (newest, release) => (!newest || compareVersions(release.version, newest.version) > 0 ? release : newest),
    undefined,
  );

/**
 * Compares the running version with the newest release. `releases` is null when GitHub couldn't be reached or its
 * answer couldn't be read, as on a server offline or on a LAN: that's "couldn't check", not an error.
 */
export function checkForUpdate(running: string | null | undefined, releases: readonly Release[] | null): UpdateCheck {
  const own = releaseVersion(running);
  if (!own) return { status: "unknown", reason: "development" };
  const newest = newestOf(releases);
  if (!releases || !newest) return { status: "unknown", reason: "unreachable" };
  if (compareVersions(own, newest.version) >= 0) return { status: "current", latest: newest.version };
  const behind = releases.filter((release) => compareVersions(release.version, own) > 0).length;
  return { status: "available", latest: newest.version, release: newest, behind };
}

/** A release in What's new: whether this install runs it already, and whether its user has yet to see it. */
export type ShownRelease = { release: Release; installed: boolean; unseen: boolean };

export type WhatsNew = {
  /** The releases, newest first. */
  releases: ShownRelease[];
  /** How many are unseen: the bell lights while there are any. */
  unread: number;
};

/**
 * Where an install starts remembering, the first time it runs with nothing remembered: its own version, so earlier
 * releases aren't new to it but later ones are. A build that isn't a release starts at the newest release, and null
 * means there's nothing to start from yet (no releases): ask again once there are.
 */
export function firstSeen(running: string | null | undefined, releases: readonly Release[] | null): string | null {
  return releaseVersion(running) ?? newestOf(releases)?.version ?? null;
}

/**
 * The releases for What's new. `seen` is the newest version its user has been shown (see `firstSeen` and
 * `markSeen`); the releases after it are unseen, at most NEW_LIMIT of them, newest first. Releases this install doesn't
 * run yet are among them: the bell tells of an update as well as of what the last one brought. With nothing seen yet,
 * nothing is new.
 */
export function whatsNew(
  releases: readonly Release[] | null,
  running: string | null | undefined,
  seen: string | null | undefined,
): WhatsNew {
  const own = releaseVersion(running);
  const from = seen ? releaseVersion(seen) : null;
  let fresh = 0;
  const shown = newestFirst(releases ?? []).map((release) => {
    const unseen = from !== null && compareVersions(release.version, from) > 0 && fresh < NEW_LIMIT;
    if (unseen) fresh++;
    return { release, installed: own !== null && compareVersions(release.version, own) <= 0, unseen };
  });
  return { releases: shown, unread: fresh };
}

/** What to remember once the user has opened What's new: the newest release, never going back. */
export function markSeen(releases: readonly Release[] | null, seen: string | null | undefined): string | null {
  const before = seen ? releaseVersion(seen) : null;
  const newest = newestOf(releases)?.version ?? null;
  if (!before) return newest;
  return newest && compareVersions(newest, before) > 0 ? newest : before;
}

// Getting it

/** A desktop app's installer on every release, by `${platform}-${arch}`: its file name and the system it's for. */
export type Installers = Readonly<Record<string, { name: string; system: string }>>;

/**
 * Where this system gets a desktop app of a release: its installer (from `installers`, the app's own), or the
 * release's page when it has none.
 */
export function downloadFor(
  release: Release,
  platform: string,
  arch: string,
  installers: Installers,
): { url: string; system: string | null } {
  const installer = installers[`${platform}-${arch}`];
  const asset = installer && release.assets.find(({ name }) => name === installer.name);
  return asset && installer ? { url: asset.url, system: installer.system } : { url: release.url, system: null };
}
