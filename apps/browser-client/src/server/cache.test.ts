import { createHash } from "node:crypto";
import { mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { open } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cacheControl, createFileHashes, FRESH, KEEP, keepableFor } from "./cache";

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

describe("what a shared cache may keep", () => {
  it("keeps bytes that are what their address names, for a page it may serve", () => {
    expect(cacheControl(sha256("go"), sha256("go"), true)).toBe(KEEP);
    expect(cacheControl(sha256("old"), sha256("go"), true)).toBe(FRESH);
    expect(cacheControl(null, sha256("go"), true)).toBe(FRESH);
    expect(cacheControl(sha256("go"), sha256("go"), false)).toBe(FRESH);
  });

  it("serves a page only when it is the service's one page", () => {
    expect(keepableFor(["https://frag16.com"], "https://frag16.com")).toBe(true);
    expect(keepableFor(["https://frag16.com"], "https://elsewhere.example")).toBe(false);
    expect(keepableFor(["https://frag16.com"], undefined)).toBe(false);
    expect(keepableFor(["https://frag16.com", "http://localhost:4321"], "https://frag16.com")).toBe(false);
  });
});

describe("a file's hash", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "frag16-play-cache-"));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  async function hashOf(hashes: ReturnType<typeof createFileHashes>, file: string) {
    const handle = await open(file);
    try {
      return await hashes.of(file, handle);
    } finally {
      await handle.close();
    }
  }

  it("is worked out once for each version of the file, and read then", async () => {
    const file = join(root, "go.wav");
    writeFileSync(file, "go");
    const hashes = createFileHashes();
    const first = await hashOf(hashes, file);
    expect(first).toEqual({ sha256: sha256("go"), size: 2, data: Buffer.from("go") });
    expect(await hashOf(hashes, file)).toEqual({ sha256: sha256("go"), size: 2 });

    // A server's file is replaced by renaming a new one over it: same name and size, another file.
    writeFileSync(join(root, "go.wav.part"), "GO");
    renameSync(join(root, "go.wav.part"), file);
    expect(await hashOf(hashes, file)).toEqual({ sha256: sha256("GO"), size: 2, data: Buffer.from("GO") });
  });

  it("forgets every file when it knows too many", async () => {
    const hashes = createFileHashes(1);
    for (const name of ["a.wav", "b.wav"]) writeFileSync(join(root, name), name);
    await hashOf(hashes, join(root, "a.wav"));
    await hashOf(hashes, join(root, "b.wav"));
    expect((await hashOf(hashes, join(root, "a.wav"))).data).toEqual(Buffer.from("a.wav"));
  });
});
