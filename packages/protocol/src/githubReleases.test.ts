import assert from "node:assert/strict";
import { test } from "vitest";
import { askGitHub, GITHUB_RELEASES as API, releasesFromGitHub } from "./githubReleases.ts";

const REPO = "https://github.com/TautvydasDerzinskas/Frag16";

/** A release as GitHub's API lists it, with the fields the apps read. */
const fromGitHub = (tag: string, more: Record<string, unknown> = {}) => ({
  tag_name: tag,
  name: tag,
  draft: false,
  prerelease: false,
  published_at: "2026-12-13T20:57:21Z",
  html_url: `${REPO}/releases/tag/${tag}`,
  body: `### Features\n\n* **server:** something new for ${tag}`,
  assets: [
    {
      name: "frag16-server-macos-arm64.dmg",
      browser_download_url: `${REPO}/releases/download/${tag}/frag16-server-macos-arm64.dmg`,
      uploader: { login: "github-actions[bot]" },
    },
  ],
  author: { login: "github-actions[bot]" },
  ...more,
});

test("GitHub's releases become Frag16's, newest first", () => {
  const releases = releasesFromGitHub([fromGitHub("v0.2.0"), fromGitHub("v0.3.0", { name: "Map votes" })]);
  assert.deepEqual(releases, [
    {
      version: "0.3.0",
      publishedAt: Date.parse("2026-12-13T20:57:21Z"),
      url: `${REPO}/releases/tag/v0.3.0`,
      title: "Map votes",
      notes: [{ kind: "feature", scope: "server", text: "something new for v0.3.0", url: null }],
      assets: [
        {
          name: "frag16-server-macos-arm64.dmg",
          url: `${REPO}/releases/download/v0.3.0/frag16-server-macos-arm64.dmg`,
        },
      ],
    },
    {
      version: "0.2.0",
      publishedAt: Date.parse("2026-12-13T20:57:21Z"),
      url: `${REPO}/releases/tag/v0.2.0`,
      // semantic-release's name is the tag: no headline.
      title: null,
      notes: [{ kind: "feature", scope: "server", text: "something new for v0.2.0", url: null }],
      assets: [
        {
          name: "frag16-server-macos-arm64.dmg",
          url: `${REPO}/releases/download/v0.2.0/frag16-server-macos-arm64.dmg`,
        },
      ],
    },
  ]);
});

test("drafts, pre-releases and releases that say nothing usable are left out", () => {
  const releases = releasesFromGitHub([
    fromGitHub("v0.4.0", { draft: true }),
    fromGitHub("v0.4.0-beta.1", { prerelease: true }),
    fromGitHub("nightly"),
    fromGitHub("v0.3.2", { published_at: null }),
    fromGitHub("v0.3.1", { html_url: "https://example.com/v0.3.1" }),
    fromGitHub("v0.3.0", { body: null, assets: [{ name: "x", browser_download_url: "https://example.com/x" }] }),
    "not a release",
  ]);
  assert.deepEqual(
    releases?.map(({ version, notes, assets }) => [version, notes.length, assets.length]),
    [["0.3.0", 0, 0]],
  );
  assert.equal(releasesFromGitHub({ message: "API rate limit exceeded" }), null);
  assert.deepEqual(releasesFromGitHub([]), []);
});

type Call = { url: string; headers: Record<string, string> };

/** A stand-in for fetch that answers with each response in turn, and notes what it was asked. */
function fakeFetch(...answers: (() => Response)[]) {
  const calls: Call[] = [];
  const fetcher = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    calls.push({ url: String(input), headers: { ...(init?.headers as Record<string, string>) } });
    const answer = answers[Math.min(calls.length, answers.length) - 1];
    if (!answer) throw new Error("no answer");
    return answer();
  };
  return { calls, fetcher };
}

const releases =
  (...versions: string[]) =>
  () =>
    new Response(JSON.stringify(versions.map((version) => fromGitHub(`v${version}`))), {
      status: 200,
      headers: { etag: `W/"${versions.join()}"` },
    });
const status = (code: number) => () => new Response(code === 304 ? null : "{}", { status: code });
const offline = () => {
  throw new TypeError("fetch failed");
};

test("GitHub is asked for the releases as its API asks, and its answer read", async () => {
  const { calls, fetcher } = fakeFetch(releases("0.3.0", "0.3.1"));
  const answer = await askGitHub(API, { userAgent: "Frag16-Server/0.3.0", etag: null, fetcher });
  assert.equal(answer.kind, "releases");
  assert.deepEqual(answer.kind === "releases" && answer.releases.map((release) => release.version), ["0.3.1", "0.3.0"]);
  assert.equal(answer.kind === "releases" && answer.etag, 'W/"0.3.0,0.3.1"');
  assert.equal(calls[0]?.url, API);
  assert.deepEqual(calls[0]?.headers, {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "Frag16-Server/0.3.0",
  });
});

test("asking again with the last tag costs nothing when nothing changed", async () => {
  const { calls, fetcher } = fakeFetch(status(304));
  assert.deepEqual(await askGitHub(API, { userAgent: "Frag16-Server/0.3.0", etag: 'W/"abc"', fetcher }), {
    kind: "unchanged",
  });
  assert.equal(calls[0]?.headers["If-None-Match"], 'W/"abc"');
});

test("no network, an error, a limit reached or an answer that is not releases is a failed check", async () => {
  const answers = [
    offline,
    status(500),
    status(403),
    () => new Response("not JSON", { status: 200 }),
    () => new Response('{"message":"Not Found"}', { status: 200 }),
    () => new Response("x".repeat(3 * 1024 * 1024), { status: 200 }),
  ];
  for (const answer of answers) {
    const { fetcher } = fakeFetch(answer);
    assert.deepEqual(await askGitHub(API, { userAgent: "Frag16-Server/0.3.0", etag: null, fetcher }), {
      kind: "failed",
    });
  }
  // GitHub that never answers.
  const silent = (_: string | URL | Request, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
    });
  assert.deepEqual(
    await askGitHub(API, { userAgent: "Frag16-Server/0.3.0", etag: null, fetcher: silent, timeout: 10 }),
    {
      kind: "failed",
    },
  );
});
