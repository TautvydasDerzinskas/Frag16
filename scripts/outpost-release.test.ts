import { describe, expect, it } from "vitest";
import { outpostCommits, outpostPlugin, ships } from "./outpost-release.ts";

const files: Record<string, string[]> = {
  outpost: ["apps/outpost/src/main/server.ts"],
  client: ["apps/web/components/game/overlay/Hud.tsx", "docs/game-client.md"],
  play: ["apps/play/src/page/main.tsx"],
  icons: ["apps/web/components/Icons.tsx"],
  theme: ["packages/theme/scss/_tokens.scss"],
  site: ["apps/web/app/page.tsx", "apps/gateway/src/server.ts"],
  db: ["packages/db/src/schema.ts"],
  docs: ["README.md"],
  licence: ["LICENSE"],
};
const commit = (hash: string, message: string) => ({ hash, message });
type Commit = ReturnType<typeof commit> & { committerDate?: string };
const context = (...commits: Commit[]) => ({
  cwd: ".",
  commits,
  logger: { log() {} },
  options: {},
});

describe("Outpost's releases", () => {
  it("counts commits to Outpost, the play page it serves and what that builds from, its packages and the licence", () => {
    expect(ships(files.outpost!)).toBe(true);
    expect(ships(files.client!)).toBe(true);
    expect(ships(files.play!)).toBe(true);
    expect(ships(files.icons!)).toBe(true);
    expect(ships(files.theme!)).toBe(true);
    expect(ships(files.licence!)).toBe(true);
  });

  it("leaves out the site, its services and database, and the docs", () => {
    expect(ships(files.site!)).toBe(false);
    expect(ships(files.db!)).toBe(false);
    expect(ships(files.docs!)).toBe(false);
    // A folder name that only starts like a shipped one.
    expect(ships(["apps/outposts/x.ts", "LICENSE.md"])).toBe(false);
  });

  it("keeps only the commits that change what Outpost ships", () => {
    const all = context(
      commit("outpost", "fix(outpost): x"),
      commit("site", "feat(web): y"),
      commit("client", "feat(web): z"),
    );
    const kept = outpostCommits(all, (hash) => files[hash] ?? []);
    expect(kept.commits.map((c) => c.hash)).toEqual(["outpost", "client"]);
    expect(kept.cwd).toBe(".");
  });

  it("makes no release for a site-only feature, and a minor one when Outpost gains one", async () => {
    const { analyzeCommits } = outpostPlugin((hash) => files[hash] ?? []);
    const config = { preset: "conventionalcommits" };
    expect(await analyzeCommits(config, context(commit("site", "feat(web): new page")))).toBeNull();
    expect(
      await analyzeCommits(config, context(commit("site", "feat(web): a"), commit("outpost", "fix(outpost): b"))),
    ).toBe("patch");
    expect(await analyzeCommits(config, context(commit("outpost", "feat(outpost): play button")))).toBe("minor");
  });

  it("writes the release notes from the commits that ship, with the conventional commits preset", async () => {
    const { generateNotes } = outpostPlugin((hash) => files[hash] ?? []);
    const release = {
      ...context(
        { hash: "outpost", message: "feat(outpost): play button", committerDate: "2026-12-13T16:00:00Z" },
        { hash: "site", message: "feat(web): new page", committerDate: "2026-12-13T16:00:00Z" },
      ),
      lastRelease: { gitTag: "v0.5.0", version: "0.5.0" },
      nextRelease: { gitTag: "v0.6.0", version: "0.6.0" },
      options: { repositoryUrl: "https://github.com/TautvydasDerzinskas/project-cstrike.git" },
    };
    const notes = await generateNotes({ preset: "conventionalcommits" }, release);
    expect(notes).toContain("0.6.0");
    expect(notes).toMatch(/### Features[\s\S]*play button/);
    expect(notes).not.toContain("new page");
  });
});
