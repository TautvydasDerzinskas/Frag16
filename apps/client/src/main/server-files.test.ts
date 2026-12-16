import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { syncServerFiles, type SyncProgress } from "./server-files";

const sha = (data: string) => createHash("sha256").update(data).digest("hex");
const address = { host: "203.0.113.24", port: 27015 };
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function folder(files: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), "frag16-client-server-"));
  roots.push(root);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), text);
  }
  return root;
}

/** A Frag16 Server's game port: the list and the files it serves, and what was asked of it. */
function server(files: Record<string, string>, opts: { list?: unknown; corrupt?: string } = {}) {
  const asked: string[] = [];
  const fetch = async (url: string) => {
    const { pathname } = new URL(url);
    asked.push(pathname);
    if (pathname === "/frag16/files") {
      if (opts.list === null) return new Response("Not found", { status: 404 });
      const list = opts.list ?? {
        version: 1,
        pack: null,
        files: Object.entries(files).map(([path, text]) => ({ path, size: text.length, sha256: sha(text) })),
      };
      return new Response(JSON.stringify(list));
    }
    const path = decodeURIComponent(pathname.slice(1));
    const text = files[path];
    if (text === undefined) return new Response("Not found", { status: 404 });
    return new Response(path === opts.corrupt ? text.replace(/./, "X") : text);
  };
  return { fetch, asked };
}

describe("a server's own files", () => {
  it.each([true, false])("syncs a manual address with a shared listener available = %s", async (shared) => {
    const seen: string[] = [];
    const modern = "http://203.0.113.24:27023/servers/27015";
    const legacy = "http://203.0.113.24:27015";
    const fixture = server({ "sound/hello.wav": "hello" });
    const result = await syncServerFiles({
      address,
      servicePort: "discover",
      folder: folder(),
      fetch: async (url) => {
        seen.push(url);
        if (!shared && url.startsWith(modern)) throw Error("Connection refused");
        return fixture.fetch(url.replace(modern, legacy));
      },
    });
    expect(result.kind).toBe("synced");
    expect(seen).toEqual([
      modern + "/frag16/files",
      ...(shared ? [] : [legacy + "/frag16/files"]),
      (shared ? modern : legacy) + "/sound/hello.wav",
    ]);
  });

  it("uses the listed services port and game prefix on both the list and the file", async () => {
    const seen: string[] = [];
    const origin = "http://203.0.113.24:28000/servers/27015";
    const fixture = server({ "sound/hello.wav": "hello" });
    await syncServerFiles({
      address,
      servicePort: 28000,
      folder: folder(),
      fetch: async (url) => {
        seen.push(url);
        return fixture.fetch(url.replace(origin, "http://example.test"));
      },
    });
    expect(seen).toEqual([origin + "/frag16/files", origin + "/sound/hello.wav"]);
  });
  it("are fetched before a join, checked, and kept in the server's folder", async () => {
    const files = { "sound/misc/ultimate sound.wav": "headshot", "maps/zm_own.bsp": "a map", "zm_own.wad": "wad" };
    const { fetch } = server(files);
    const at = folder();
    const seen: SyncProgress[] = [];
    const result = await syncServerFiles({ address, folder: at, fetch, onProgress: (p) => seen.push(p) });
    expect(result).toEqual({ kind: "synced", fetched: 3, bytes: 16, pack: null });
    expect(readFileSync(join(at, "sound/misc/ultimate sound.wav"), "utf8")).toBe("headshot");
    expect(seen.at(-1)).toEqual({ done: 16, total: 16, files: 3, of: 3 });
  });

  it("fetch only what changed, and drop what the server no longer has", async () => {
    const at = folder({ "sound/same.wav": "same", "sound/changed.wav": "old", "sound/gone.wav": "gone" });
    const { fetch, asked } = server({ "sound/same.wav": "same", "sound/changed.wav": "new one", "sound/new.wav": "n" });
    await syncServerFiles({ address, folder: at, fetch });
    expect(asked.toSorted()).toEqual(["/frag16/files", "/sound/changed.wav", "/sound/new.wav"]);
    expect(readFileSync(join(at, "sound/changed.wav"), "utf8")).toBe("new one");
    expect(existsSync(join(at, "sound/gone.wav"))).toBe(false);
  });

  it("refuse a file that doesn't arrive as listed, leaving nothing half-written", async () => {
    const { fetch } = server({ "sound/bad.wav": "abcdef" }, { corrupt: "sound/bad.wav" });
    const at = folder();
    await expect(syncServerFiles({ address, folder: at, fetch })).rejects.toThrow("didn't arrive whole");
    expect(existsSync(join(at, "sound/bad.wav"))).toBe(false);
    expect(existsSync(join(at, "sound/bad.wav.part"))).toBe(false);
  });

  it("leave the folder as it was on a server without the list", async () => {
    const at = folder({ "sound/kept.wav": "kept" });
    expect(await syncServerFiles({ address, folder: at, fetch: server({}, { list: null }).fetch })).toEqual({
      kind: "unlisted",
    });
    expect(existsSync(join(at, "sound/kept.wav"))).toBe(true);
    const garbled = server({}, { list: { version: 9 } });
    expect((await syncServerFiles({ address, folder: at, fetch: garbled.fetch })).kind).toBe("unlisted");
  });

  it("never write outside the server's folder, whatever the list says", async () => {
    const list = { version: 1, pack: null, files: [{ path: "../../escape.wav", size: 1, sha256: sha("x") }] };
    const at = folder();
    const result = await syncServerFiles({ address, folder: at, fetch: server({}, { list }).fetch });
    expect(result).toEqual({ kind: "synced", fetched: 0, bytes: 0, pack: null });
    expect(existsSync(join(at, "..", "..", "escape.wav"))).toBe(false);
  });
});
