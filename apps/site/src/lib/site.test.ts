import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CLIENT_APPS, clientLink, RELEASES, SERVER_APPS, webLink } from "./site";

type Builder = { build: Record<"mac" | "win" | "linux", { target: string; artifactName: string }> };
const builder = (app: string) =>
  JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "..", app, "package.json"), "utf8")) as Builder;
const EXT = { dmg: "dmg", nsis: "exe", AppImage: "AppImage" } as Record<string, string>;
/** The files electron-builder makes for an app, by the system the site names. */
const made = (app: string) => {
  const { mac, win, linux } = builder(app).build;
  const name = ({ target, artifactName }: { target: string; artifactName: string }) =>
    artifactName.replace("${ext}", EXT[target]!);
  return { Windows: name(win), macOS: name(mac), Linux: name(linux) };
};

describe("the downloads", () => {
  it("name the files CI puts on each release, for the server and the game client", () => {
    for (const [apps, app] of [
      [SERVER_APPS, "server"],
      [CLIENT_APPS, "client"],
    ] as const) {
      const files = made(app);
      expect(apps.map((download) => download.os)).toEqual(["Windows", "macOS", "Linux"]);
      for (const download of apps) {
        expect(download.file).toBe(files[download.os]);
        expect(download.href).toBe(`${RELEASES}/latest/download/${download.file}`);
      }
    }
  });
});

describe("Play on web", () => {
  it("opens the play page with the server's address and port", () => {
    expect(webLink("203.0.113.7:27015")).toBe("/play/?server=203.0.113.7:27015");
    expect(webLink("a&b=c:1")).toBe("/play/?server=a%26b%3Dc:1");
  });
});

describe("Play on downloaded client", () => {
  it("opens the server's address and port in the client", () => {
    expect(clientLink("203.0.113.7:27015")).toBe("frag16://203.0.113.7:27015");
    expect(clientLink("play.example.com:27016")).toBe("frag16://play.example.com:27016");
  });
});
