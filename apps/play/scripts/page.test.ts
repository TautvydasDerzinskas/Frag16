import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import browser from "../../browser-client/package.json";
import web from "../../web/package.json";
import play from "../package.json";
import { pageBundle } from "./page";

describe("the play page's script", () => {
  // Docker installs just the selected workspace. A root install can mask a missing dependency of the shared HUD.
  it("installs the scoreboard flags with each standalone play page", () => {
    for (const page of [play, browser]) {
      expect(page.dependencies, page.name).toMatchObject({ "flag-icons": web.dependencies["flag-icons"] });
    }
  });

  // The page has no global React: JSX compiled the classic way (React.createElement) throws when it renders, as the
  // link that stands in for next/link did.
  it("compiles every component's JSX for React's automatic runtime", async () => {
    const { outputFiles } = await build({ ...pageBundle(join(tmpdir(), "play.js")), write: false });
    const script = outputFiles.find((file) => file.path.endsWith("play.js"))?.text ?? "";
    expect(script).toContain("createRoot");
    expect(script).toContain("*bot");
    expect(script).toContain("No country flag");
    const css = outputFiles.find((file) => file.path.endsWith("play.css"))?.text ?? "";
    expect(css).toContain("data-country=LT");
    // The setup previews share a single scene, served beside the page in the standalone build.
    const scenes = outputFiles.filter(
      (file) => file.path.endsWith(".webp") && file.path.includes("classic-bomb-planted"),
    );
    expect(scenes).toHaveLength(1);
    expect(css).toContain("classic-bomb-planted");
    expect(outputFiles.some((file) => /lt-[\w-]+\.svg$/.test(file.path))).toBe(true);
    expect(script.match(/\bReact\.createElement\(.{0,40}/g)).toBeNull();
  }, 60_000);
});
