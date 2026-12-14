import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { ClientUpdates } from "../shared/updates";
import { CHECK_HOURS, createUpdates, parseStored, RECHECK, RETRY, type UpdatesHost } from "./updates";

const REPO = "https://github.com/TautvydasDerzinskas/Frag16";
const API = "https://api.github.com/repos/TautvydasDerzinskas/Frag16/releases?per_page=10";

/** A release as GitHub's API lists it, with the client's macOS installer. */
const fromGitHub = (version: string, scope: string) => ({
  tag_name: `v${version}`,
  name: `v${version}`,
  draft: false,
  prerelease: false,
  published_at: "2026-12-14T20:00:00Z",
  html_url: `${REPO}/releases/tag/v${version}`,
  body: `### Features\n\n* **${scope}:** something new in ${version}`,
  assets: [
    {
      name: "frag16-client-macos-arm64.dmg",
      browser_download_url: `${REPO}/releases/download/v${version}/frag16-client-macos-arm64.dmg`,
    },
  ],
});

const listing =
  (...releases: [string, string][]) =>
  () =>
    new Response(JSON.stringify(releases.map(([version, scope]) => fromGitHub(version, scope))), {
      status: 200,
      headers: { etag: `W/"${releases.length}"` },
    });
const notModified = () => new Response(null, { status: 304 });
const offline = (): Response => {
  throw new TypeError("fetch failed");
};

const folders: string[] = [];
afterAll(() => {
  for (const dir of folders) rmSync(dir, { recursive: true, force: true });
});

/** A version check over a fresh folder, answered by `answers` in turn; `calls` notes what GitHub was asked. */
function updates({ version = "0.23.0", answers = [] as (() => Response)[], more = {} as Partial<UpdatesHost> } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "frag16-client-updates-"));
  folders.push(dir);
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const views: ClientUpdates[] = [];
  let clock = Date.UTC(2026, 11, 15, 12);
  const host: UpdatesHost = {
    file: join(dir, "updates.json"),
    version,
    url: API,
    platform: "darwin",
    arch: "arm64",
    now: () => clock,
    fetcher: async (input, init) => {
      calls.push({ url: String(input), headers: { ...(init?.headers as Record<string, string>) } });
      const answer = answers[Math.min(calls.length, answers.length) - 1];
      if (!answer) throw new Error("no answer");
      return answer();
    },
    changed: (view) => views.push(view),
    ...more,
  };
  const later = (ms: number) => {
    clock += ms;
  };
  return { host, calls, views, later, check: createUpdates(host) };
}

/** Lets a check started without waiting for it finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("the game client's version check", () => {
  it("asks GitHub as Frag16 and offers a release that changes the game", async () => {
    const { check, calls, views } = updates({ answers: [listing(["0.24.0", "game"], ["0.23.0", "client"])] });
    const view = await check.check();
    expect(calls[0]?.url).toBe(API);
    expect(calls[0]?.headers["User-Agent"]).toBe("Frag16/0.23.0");
    expect(view.status).toBe("available");
    expect(view.latest).toBe("0.24.0");
    expect(view.download?.file).toBe("frag16-client-macos-arm64.dmg");
    // The launcher heard it was checking, then the answer.
    expect(views.map((v) => v.status)).toEqual(["checking", "available"]);
  });

  it("stays up to date when the newer release changes only Frag16 Server", async () => {
    const { check } = updates({ answers: [listing(["0.24.0", "server"], ["0.23.0", "client"])] });
    expect((await check.check()).status).toBe("current");
  });

  it("keeps the answer for the next start, which still knows of the update offline", async () => {
    const first = updates({ answers: [listing(["0.24.0", "game"])] });
    await first.check.check();
    expect(JSON.parse(readFileSync(first.host.file, "utf8")).releases).toHaveLength(1);
    const again = createUpdates({ ...first.host, fetcher: async () => offline() });
    expect(again.view().status).toBe("available");
    expect((await again.check()).status).toBe("available");
  });

  it("couldn't check with no answer and nothing known", async () => {
    const { check } = updates({ answers: [offline] });
    const view = await check.check();
    expect(view.status).toBe("unreachable");
    expect(view.releases).toEqual([]);
  });

  it("asks again with the last tag, which costs nothing when nothing changed", async () => {
    const { check, calls, later } = updates({ answers: [listing(["0.24.0", "game"]), notModified] });
    await check.check();
    later(RECHECK);
    const view = await check.check();
    expect(calls[1]?.headers["If-None-Match"]).toBe('W/"1"');
    expect(view.status).toBe("available");
  });

  it("asks GitHub at most once a minute when asked to check now", async () => {
    const { check, calls, later } = updates({ answers: [listing(["0.23.0", "client"])] });
    await check.check();
    await check.check();
    expect(calls).toHaveLength(1);
    later(RECHECK);
    await check.check();
    expect(calls).toHaveLength(2);
  });

  it("asks again when one is due, and holds a check that comes due during a match", async () => {
    let match = false;
    const { check, calls, later } = updates({
      answers: [listing(["0.23.0", "client"])],
      more: { busy: () => match },
    });
    check.whenDue();
    await settle();
    expect(calls).toHaveLength(1);
    later(CHECK_HOURS * 60 * 60 * 1000 - 1);
    check.whenDue();
    await settle();
    expect(calls).toHaveLength(1);
    later(1);
    match = true;
    check.whenDue();
    await settle();
    expect(calls).toHaveLength(1);
    // Back in the launcher.
    match = false;
    check.whenDue();
    await settle();
    expect(calls).toHaveLength(2);
  });

  it("asks again sooner after a check with no answer", async () => {
    const { check, calls, later } = updates({ answers: [offline, listing(["0.24.0", "game"])] });
    check.whenDue();
    await settle();
    later(RETRY);
    check.whenDue();
    await settle();
    expect(calls).toHaveLength(2);
    expect(check.view().status).toBe("available");
  });

  it("never asks from a local build, which has no version to compare", async () => {
    const { check, calls } = updates({ version: "0.0.0", answers: [listing(["0.24.0", "game"])] });
    expect((await check.check()).status).toBe("development");
    expect(calls).toHaveLength(0);
  });

  it("reads back only what's sound in updates.json", () => {
    expect(parseStored(null)).toEqual({ checkedAt: null, etag: null, releases: [] });
    expect(parseStored({ checkedAt: "soon", etag: 4, releases: [{ version: "nope" }] })).toEqual({
      checkedAt: null,
      etag: null,
      releases: [],
    });
    const { host } = updates();
    writeFileSync(host.file, "not JSON");
    expect(createUpdates(host).view().status).toBe("unreachable");
  });
});
