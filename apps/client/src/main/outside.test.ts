import { describe, expect, it } from "vitest";
import { outsideLink } from "./outside";

describe("what the window may open in the browser", () => {
  it("opens frag16.com's pages", () => {
    expect(outsideLink("https://frag16.com/downloads/")).toBe("https://frag16.com/downloads/");
    expect(outsideLink("https://play.frag16.com/")).toBe("https://play.frag16.com/");
  });

  it("opens an update's installer and release, in Frag16's repository on GitHub", () => {
    const file =
      "https://github.com/TautvydasDerzinskas/Frag16/releases/download/v0.24.0/frag16-client-macos-arm64.dmg";
    expect(outsideLink(file)).toBe(file);
    const page = "https://github.com/TautvydasDerzinskas/Frag16/releases/tag/v0.24.0";
    expect(outsideLink(page)).toBe(page);
  });

  it("opens nothing else", () => {
    for (const url of [
      "http://frag16.com/",
      "https://frag16.com.example.org/",
      "https://github.com/someone-else/Frag16/releases",
      "https://user:pass@github.com/TautvydasDerzinskas/Frag16/releases",
      "file:///etc/passwd",
      "javascript:alert(1)",
      "not a link",
    ])
      expect(outsideLink(url), url).toBeUndefined();
  });
});
