import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("SERVER_DIR", () => {
  it("is the dev game server's folder unless DEV_SERVER_DIR names another, such as the desktop app's", async () => {
    vi.stubEnv("DEV_SERVER_DIR", undefined);
    const own = await import("./paths.js");
    expect(own.SERVER_DIR).toBe(join(own.ROOT, ".cache", "dev-server", "engine", "cstrike"));
    vi.resetModules();
    vi.stubEnv(
      "DEV_SERVER_DIR",
      "/Users/someone/Library/Application Support/Frag16 Self-hosted Server/engine-v1/cstrike",
    );
    const other = await import("./paths.js");
    expect(other.SERVER_DIR).toBe(
      "/Users/someone/Library/Application Support/Frag16 Self-hosted Server/engine-v1/cstrike",
    );
  });
});
