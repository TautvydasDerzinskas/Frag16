import { describe, expect, it } from "vitest";
import { serverCommits, serverPlugin, ships } from "./server-release.ts";

const files: Record<string, string[]> = {
  server: ["apps/server/src/main/server.ts"],
  gameClient: ["apps/client/src/main/main.ts"],
  modeNames: ["apps/site/src/lib/servers.ts"],
  client: ["apps/web/components/game/overlay/Hud.tsx", "docs/game-client.md"],
  play: ["apps/play/src/page/main.tsx"],
  icons: ["apps/web/components/Icons.tsx"],
  theme: ["packages/theme/scss/_tokens.scss"],
  pictures: ["apps/site/public/maps/de_dust2.backdrop.jpg"],
  site: ["apps/web/app/page.tsx", "apps/site/src/pages/index.astro"],
  registry: ["apps/registry/src/api.ts"],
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

describe("Frag16 Server's releases", () => {
  it("counts commits to Frag16 Server, the play page it serves and what that builds from, its packages and the licence", () => {
    // The play page's loading screen shows the stock maps' pictures, which the image copies from the site's folder.
    expect(ships(files.pictures!)).toBe(true);
    expect(ships(["apps/site/src/assets/shots/game/classic-bomb-planted.webp"])).toBe(true);
    expect(ships(files.server!)).toBe(true);
    expect(ships(files.client!)).toBe(true);
    expect(ships(files.play!)).toBe(true);
    expect(ships(files.icons!)).toBe(true);
    expect(ships(files.theme!)).toBe(true);
    expect(ships(files.licence!)).toBe(true);
  });

  it("counts commits to Frag16's game client, released with it, and the list helpers it shares with the site", () => {
    expect(ships(files.gameClient!)).toBe(true);
    expect(ships(files.modeNames!)).toBe(true);
  });

  it("leaves out the site, the registry and the docs", () => {
    expect(ships(files.site!)).toBe(false);
    expect(ships(files.registry!)).toBe(false);
    expect(ships(files.docs!)).toBe(false);
    // A folder name that only starts like a shipped one.
    expect(ships(["apps/servers/x.ts", "LICENSE.md"])).toBe(false);
  });

  it("keeps only the commits that change what Frag16 Server ships", () => {
    const all = context(
      commit("server", "fix(server): x"),
      commit("site", "feat(web): y"),
      commit("client", "feat(web): z"),
    );
    const kept = serverCommits(all, (hash) => files[hash] ?? []);
    expect(kept.commits.map((c) => c.hash)).toEqual(["server", "client"]);
    expect(kept.cwd).toBe(".");
  });

  it("makes no release for a site-only feature, and a minor one when Frag16 Server gains one", async () => {
    const { analyzeCommits } = serverPlugin((hash) => files[hash] ?? []);
    const config = { preset: "conventionalcommits" };
    expect(await analyzeCommits(config, context(commit("site", "feat(web): new page")))).toBeNull();
    expect(
      await analyzeCommits(config, context(commit("site", "feat(web): a"), commit("server", "fix(server): b"))),
    ).toBe("patch");
    expect(await analyzeCommits(config, context(commit("server", "feat(server): play button")))).toBe("minor");
  });

  it("writes the release notes from the commits that ship, with the conventional commits preset", async () => {
    const { generateNotes } = serverPlugin((hash) => files[hash] ?? []);
    const release = {
      ...context(
        { hash: "server", message: "feat(server): play button", committerDate: "2026-12-13T16:00:00Z" },
        { hash: "site", message: "feat(web): new page", committerDate: "2026-12-13T16:00:00Z" },
      ),
      lastRelease: { gitTag: "v0.5.0", version: "0.5.0" },
      nextRelease: { gitTag: "v0.6.0", version: "0.6.0" },
      options: { repositoryUrl: "https://github.com/TautvydasDerzinskas/Frag16.git" },
    };
    const notes = await generateNotes({ preset: "conventionalcommits" }, release);
    expect(notes).toContain("0.6.0");
    expect(notes).toMatch(/### Features[\s\S]*play button/);
    expect(notes).not.toContain("new page");
  });
});
