import { describe, expect, it } from "vitest";
import type { StatusReply } from "@frag16/protocol";
import { parseReply, probe } from "./probe";
import { fakeDial, httpJson, nonceOf } from "./testing/socket";

const NONCE = "abcdefghijklmnopqrstuvwx";
const status = (nonce: string): StatusReply => ({
  nonce,
  name: "Frag16 Classic",
  map: "de_dust2",
  players: 10,
  bots: 8,
  slots: 16,
  mode: "classic",
  version: "0.1.0",
});

describe("probe", () => {
  it("asks the status path with the nonce, and takes a reply that carries it back", async () => {
    const seen: string[] = [];
    const dial = fakeDial((request) => {
      seen.push(request);
      return httpJson(status(nonceOf(request)));
    });
    const result = await probe(dial, "203.0.113.7", 27015, NONCE);
    expect(result).toEqual({ ok: true, status: status(NONCE) });
    expect(dial.calls).toEqual(["203.0.113.7:27015"]);
    expect(seen[0]).toMatch(/^GET \/frag16\/status\?nonce=abcdefghijklmnopqrstuvwx HTTP\/1\.1\r\n/);
  });

  it("calls a closed port unreachable", async () => {
    expect(await probe(fakeDial("refuse"), "203.0.113.7", 27015, NONCE)).toEqual({ ok: false, reason: "unreachable" });
  });

  it("gives up on a port that never answers", async () => {
    expect(await probe(fakeDial("hang"), "203.0.113.7", 27015, NONCE, 50)).toEqual({
      ok: false,
      reason: "unreachable",
    });
  });

  it("tells a port that answers with something else apart from one that doesn't answer", async () => {
    const other = fakeDial(() => "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n");
    expect(await probe(other, "203.0.113.7", 27015, NONCE)).toEqual({ ok: false, reason: "reply" });
  });
});

describe("parseReply", () => {
  it("refuses a reply with another nonce, so an old or forged reply can't list a server", () => {
    expect(parseReply(httpJson(status("zzzzzzzzzzzzzzzzzzzzzzzz")), NONCE)).toBeUndefined();
  });

  it("refuses a status outside the contract", () => {
    expect(parseReply(httpJson({ ...status(NONCE), players: 999 }), NONCE)).toBeUndefined();
    expect(parseReply(httpJson({ ...status(NONCE), map: "../../etc" }), NONCE)).toBeUndefined();
    expect(parseReply("HTTP/1.1 200 OK\r\n\r\nnot json", NONCE)).toBeUndefined();
  });
});
