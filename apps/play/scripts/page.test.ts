import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import { pageBundle } from "./page";

describe("the play page's script", () => {
  // The page has no global React: JSX compiled the classic way (React.createElement) throws when it renders, as the
  // link that stands in for next/link did.
  it("compiles every component's JSX for React's automatic runtime", async () => {
    const { outputFiles } = await build({ ...pageBundle(join(tmpdir(), "play.js")), write: false });
    const script = outputFiles.find((file) => file.path.endsWith("play.js"))?.text ?? "";
    expect(script).toContain("createRoot");
    const css = outputFiles.find((file) => file.path.endsWith("play.css"))?.text ?? "";
    expect(css).toContain("data-country=LT");
    expect(outputFiles.some((file) => /lt-[\w-]+\.svg$/.test(file.path))).toBe(true);
    expect(script.match(/\bReact\.createElement\(.{0,40}/g)).toBeNull();
  }, 60_000);
});
