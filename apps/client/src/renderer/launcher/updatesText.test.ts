import { describe, expect, it } from "vitest";
import type { ClientUpdates } from "../../shared/updates";
import { checkedAgo, installStep, releaseDate, versionLabel, youHave } from "./updatesText";

const view = (more: Partial<ClientUpdates>): ClientUpdates => ({
  running: "0.23.0",
  status: "current",
  latest: null,
  behind: 0,
  checkedAt: null,
  download: null,
  releases: [],
  ...more,
});

describe("the launcher's version check, in words", () => {
  it("lights the top bar's version while an update is out, naming it", () => {
    expect(versionLabel(view({ status: "available", latest: "0.24.0", behind: 1 }))).toEqual({
      text: "0.24.0 is out",
      lit: true,
    });
  });

  it("says plainly what it knows otherwise", () => {
    expect(versionLabel(view({ status: "current" })).text).toBe("0.23.0 · Up to date");
    expect(versionLabel(view({ status: "checking" })).text).toBe("0.23.0 · Checking");
    expect(versionLabel(view({ status: "unreachable" })).text).toBe("0.23.0 · Couldn't check");
    expect(versionLabel(view({ running: "0.0.0", status: "development" })).text).toBe("Local build");
  });

  it("says how far behind only when it's more than one release", () => {
    expect(youHave(view({ behind: 1 }))).toBe("You have 0.23.0.");
    expect(youHave(view({ behind: 3 }))).toBe("You have 0.23.0, 3 releases behind.");
  });

  it("tells each system how to install the download", () => {
    expect(installStep("macOS")).toMatch(/drag Frag16 to Applications/);
    expect(installStep("Windows")).toMatch(/installs over this one/);
    expect(installStep("Linux")).toMatch(/AppImage/);
    expect(installStep(null)).toMatch(/Its page has the installers/);
  });

  it("says when it last heard from GitHub", () => {
    const now = Date.UTC(2026, 11, 15, 12);
    expect(checkedAgo(now - 20_000, now)).toBe("just now");
    expect(checkedAgo(now - 60_000, now)).toBe("1 minute ago");
    expect(checkedAgo(now - 5 * 60_000, now)).toBe("5 minutes ago");
    expect(checkedAgo(now - 3 * 3_600_000, now)).toBe("3 hours ago");
    expect(checkedAgo(now - 3 * 86_400_000, now)).toBe("3 days ago");
    // A clock set back reads as just now.
    expect(checkedAgo(now + 60_000, now)).toBe("just now");
  });

  it("dates a release as players read it", () => {
    expect(releaseDate(new Date(2026, 11, 15, 12).getTime())).toBe("15 Dec 2026");
  });
});
