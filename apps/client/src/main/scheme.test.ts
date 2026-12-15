import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { ServerContent } from "./content";
import { APP_ORIGIN, createAppScheme, isGamePage, PAGE_POLICY, pageFile } from "./scheme";

const root = mkdtempSync(join(tmpdir(), "frag16-scheme-"));
const ui = join(root, "ui");
mkdirSync(join(ui, "maps"), { recursive: true });
writeFileSync(join(ui, "index.html"), "<!doctype html><title>Frag16</title>");
writeFileSync(join(ui, "maps", "de_dust2.jpg"), "jpeg");
writeFileSync(join(ui, "maps", "war3-race.orc.webp"), "webp");
writeFileSync(join(root, "secret.txt"), "not for the page");
const wasm = join(root, "xash.wasm");
writeFileSync(wasm, "\0asm");
afterAll(() => rmSync(root, { recursive: true, force: true }));

const asked: { path: string; query: string }[] = [];
const server: ServerContent = {
  reply(path, query) {
    asked.push({ path, query: query.toString() });
    if (path === "manifest.json") return { kind: "json", body: { map: query.get("map") } };
    if (path === "engine/xash.wasm") return { kind: "file", file: wasm };
    if (path.startsWith("files/")) return { kind: "bytes", data: new Uint8Array([1, 2, 3]) };
    return { kind: "missing" };
  },
};
const handle = createAppScheme({ ui, content: (name) => (name === "203.0.113.5_27015" ? server : undefined) });
const get = (path: string, init?: RequestInit) => handle(new Request(APP_ORIGIN + path, init));

describe("app://frag16", () => {
  it("limits the country request to Frag16 and returns only the country", async () => {
    const handler = createAppScheme({
      ui,
      content: () => undefined,
      fetchCountry: async (url, init) => {
        expect(url).toBe("https://frag16.com/api/country");
        expect(init.credentials).toBe("omit");
        return Response.json({ country: "LT", extra: "discard" });
      },
    });
    const response = await handler(new Request(APP_ORIGIN + "/api/country?ignored=1"));
    expect(await response.json()).toEqual({ country: "LT" });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("serves the pages with their policy, and the files beside them", async () => {
    const page = await get("/");
    expect(page.status).toBe(200);
    expect(page.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(page.headers.get("content-security-policy")).toBe(PAGE_POLICY);
    expect(await page.text()).toContain("<title>Frag16</title>");

    const picture = await get("/maps/de_dust2.jpg");
    expect(picture.headers.get("content-type")).toBe("image/jpeg");
    expect(picture.headers.get("content-length")).toBe("4");
    expect(picture.headers.get("content-security-policy")).toBeNull();
    expect((await get("/maps/none.jpg")).status).toBe(404);
    // War3FT's race portraits.
    expect((await get("/maps/war3-race.orc.webp")).headers.get("content-type")).toBe("image/webp");
  });

  it("never reads outside the pages' folder", async () => {
    expect(pageFile(ui, "../secret.txt")).toBeUndefined();
    expect(pageFile(ui, "maps/../../secret.txt")).toBeUndefined();
    for (const path of ["/%2e%2e/secret.txt", "/maps/%2e%2e%2f%2e%2e%2fsecret.txt", "/%E0%A4%A"])
      expect((await get(path)).status).toBeGreaterThanOrEqual(400);
    expect((await handle(new Request("app://elsewhere/index.html"))).status).toBe(404);
    expect((await get("/index.html", { method: "POST", body: "x" })).status).toBe(405);
  });

  it("answers a prepared server's content, and nothing for any other server", async () => {
    const manifest = await get("/content/203.0.113.5_27015/manifest.json?map=de_dust2");
    expect(await manifest.json()).toEqual({ map: "de_dust2" });
    const engine = await get("/content/203.0.113.5_27015/engine/xash.wasm");
    expect(engine.headers.get("content-type")).toBe("application/wasm");
    expect(new Uint8Array(await engine.arrayBuffer())).toEqual(new Uint8Array([0, 0x61, 0x73, 0x6d]));
    const bytes = await get("/content/203.0.113.5_27015/files/gfx.wad?h=ab");
    expect(new Uint8Array(await bytes.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(asked.at(-1)).toEqual({ path: "files/gfx.wad", query: "h=ab" });

    expect((await get("/content/203.0.113.5_27015/custom/none.wav")).status).toBe(404);
    expect((await get("/content/198.51.100.1_27015/manifest.json?map=de_dust2")).status).toBe(404);
  });
});

describe("the game page", () => {
  it("is game.html of the app's own origin, whatever its query or hash", () => {
    expect(isGamePage("app://frag16/game.html")).toBe(true);
    expect(isGamePage("app://frag16/game.html?x=1#y")).toBe(true);
    expect(isGamePage(`${APP_ORIGIN}/index.html`)).toBe(false);
    expect(isGamePage("app://frag16/game.html.evil")).toBe(false);
    expect(isGamePage("https://frag16.com/game.html")).toBe(false);
  });
});
