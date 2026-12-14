// The game client's version check, in the main process: it asks GitHub for Frag16's releases at start and every 6
// hours, but never during a match (a check that comes due then waits for the launcher). It keeps the last answer in
// updates.json beside the client's settings, and tells the launcher what it makes of them (shared/updates.ts).
// Offline, the last answer still says what's new. A local build has no version to compare, so it never asks. The
// window never reaches GitHub itself.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { askGitHub } from "@frag16/protocol/githubReleases";
import { newestFirst, parseRelease, type Release, releaseVersion } from "@frag16/protocol/releases";
import { type ClientUpdates, clientUpdates } from "../shared/updates";

/** How often it asks: well under GitHub's 60 requests an hour for each address that doesn't sign in. */
export const CHECK_HOURS = 6;
/** "Check now" asks GitHub at most this often, in milliseconds. */
export const RECHECK = 60_000;
/** After a check with no answer, the next comes this much sooner than CHECK_HOURS, in milliseconds. */
export const RETRY = 30 * 60_000;
/** How often it looks whether a check is due, in milliseconds. */
export const TICK = 10 * 60_000;

/** What updates.json keeps: GitHub's last answer. */
export type Stored = {
  /** When GitHub last answered, in milliseconds. */
  checkedAt: number | null;
  /** GitHub's tag for that answer, so asking again costs nothing when nothing changed. */
  etag: string | null;
  releases: Release[];
};

const empty = (): Stored => ({ checkedAt: null, etag: null, releases: [] });

/** updates.json as read back, keeping whatever of it is sound. */
export function parseStored(data: unknown): Stored {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return empty();
  const { checkedAt, etag, releases } = data as Record<string, unknown>;
  return {
    checkedAt: typeof checkedAt === "number" && Number.isFinite(checkedAt) ? checkedAt : null,
    etag: typeof etag === "string" && etag.length <= 200 ? etag : null,
    releases: Array.isArray(releases) ? newestFirst(releases.flatMap((release) => parseRelease(release) ?? [])) : [],
  };
}

function read(file: string): Stored {
  try {
    return parseStored(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    return empty();
  }
}

function write(file: string, stored: Stored): void {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file + ".part", JSON.stringify(stored, null, 2) + "\n");
    renameSync(file + ".part", file);
  } catch {
    // A folder that can't be written only means asking again next time.
  }
}

export type UpdatesHost = {
  /** updates.json. */
  file: string;
  /** This app's version. */
  version: string;
  /** GitHub's releases for Frag16; undefined asks nothing (the unit tests). */
  url?: string;
  platform: string;
  arch: string;
  fetcher?: typeof fetch;
  now?: () => number;
  /** A match is on: a check that comes due waits until it ends. */
  busy?: () => boolean;
  /** Called with what the launcher shows, whenever it may have changed. */
  changed: (view: ClientUpdates) => void;
};

export function createUpdates(host: UpdatesHost) {
  const now = host.now ?? Date.now;
  let stored = read(host.file);
  let checking = false;
  /** The last check got no answer. */
  let failed = false;
  let asked = 0;
  let timer: ReturnType<typeof setInterval> | undefined;

  const view = (): ClientUpdates =>
    clientUpdates({
      running: host.version,
      releases: stored.releases,
      checkedAt: stored.checkedAt,
      checking,
      failed,
      platform: host.platform,
      arch: host.arch,
    });

  async function check(): Promise<void> {
    if (!host.url || checking || !releaseVersion(host.version)) return;
    checking = true;
    asked = now();
    host.changed(view());
    const answer = await askGitHub(host.url, {
      userAgent: `Frag16/${host.version.slice(0, 32)}`,
      etag: stored.releases.length ? stored.etag : null,
      fetcher: host.fetcher,
    });
    checking = false;
    failed = answer.kind === "failed";
    if (answer.kind === "releases") stored = { checkedAt: now(), etag: answer.etag, releases: answer.releases };
    else if (answer.kind === "unchanged") stored = { ...stored, checkedAt: now() };
    if (!failed) write(host.file, stored);
    host.changed(view());
  }

  /** Checks when one is due: CHECK_HOURS after the last (RETRY after one with no answer), and no match is on. */
  function whenDue(): void {
    const wait = failed ? RETRY : CHECK_HOURS * 60 * 60 * 1000;
    if (now() - asked >= wait && !host.busy?.()) void check();
  }

  return {
    view,
    whenDue,
    /** Checks now, then whenever one comes due. */
    start(): void {
      whenDue();
      timer = setInterval(whenDue, TICK);
      timer.unref?.();
    },
    stop(): void {
      clearInterval(timer);
    },
    /** "Check now": asks GitHub unless it was asked in the last minute, then says what it knows. */
    async check(): Promise<ClientUpdates> {
      if (now() - asked >= RECHECK) await check();
      return view();
    },
  };
}
