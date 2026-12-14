import { describe, expect, it } from "vitest";
import { localStore } from "./store";

describe("the game files on this computer, by hash", () => {
  it("are what the main process serves under the server's content base, and nothing is kept", async () => {
    const asked: string[] = [];
    const get = (async (url: string) => {
      asked.push(url);
      if (url.endsWith("hashes.json")) return Response.json(["aa", "bb"]);
      if (url.endsWith("by-hash/aa")) return new Response(new Uint8Array([1, 2]));
      return new Response("Not found", { status: 404 });
    }) as typeof fetch;
    const store = localStore("content/203.0.113.5_27015/", get);
    expect(await store.hashes()).toEqual(new Set(["aa", "bb"]));
    expect(await store.get("aa")).toEqual(new Uint8Array([1, 2]));
    expect(await store.get("cc")).toBeUndefined();
    await store.put("dd", new Uint8Array([3]));
    expect(asked).toEqual([
      "content/203.0.113.5_27015/hashes.json",
      "content/203.0.113.5_27015/by-hash/aa",
      "content/203.0.113.5_27015/by-hash/cc",
    ]);
  });
});
