import { describe, expect, it } from "vitest";
import { classify } from "./console";

// Lines as the engine prints them (captured from a real join of the War3FT dev server).
describe("engine console", () => {
  it("reads past the timestamp the engine puts in front of a line", () => {
    expect(classify("[21:58:26] Verifying and downloading resources...")).toEqual({ kind: "verifying" });
    expect(classify("[9:05:01] Host_Error: Server shutting down")).toEqual({
      kind: "error",
      message: "Server shutting down",
    });
  });

  it("names the files the engine couldn't load, relative to the game folders", () => {
    expect(classify("[21:58:26] Error: Could not load sound sound/buttons/blip1.wav")).toEqual({
      kind: "missing",
      name: "sound/buttons/blip1.wav",
    });
    expect(classify("Error: Could not load sound ambience/flameburst1.wav")).toEqual({
      kind: "missing",
      name: "sound/ambience/flameburst1.wav",
    });
    expect(classify("[21:58:27] Error: Could not load model sprites/nhth1.spr from disk")).toEqual({
      kind: "missing",
      name: "sprites/nhth1.spr",
    });
  });

  it("follows a join from the server's answer to the match", () => {
    expect(classify("[22:13:44] Trying to connect with modern protocol")).toBeUndefined();
    expect(classify("BUILD 4271 SERVER (0 CRC)")).toEqual({ kind: "connected" });
    expect(classify("[22:14:35] Setting up renderer...")).toEqual({ kind: "loading" });
    expect(classify("[22:14:35] SKY:  desrt, desbk, deslf, desft, desup, desdn. done")).toEqual({ kind: "loading" });
    expect(classify("[22:14:36] client connected at 51.87 sec")).toEqual({ kind: "ingame" });
  });

  it("notices files the engine fetched from the server itself", () => {
    expect(classify("[22:07:13] processing downloaded/sound/buttons/blip1.wav")).toEqual({
      kind: "downloaded",
      name: "sound/buttons/blip1.wav",
    });
    expect(classify("[22:07:13] processing downloaded/wc3.css")).toEqual({ kind: "downloaded", name: "wc3.css" });
  });

  it("ignores ordinary engine errors that don't stop a join", () => {
    expect(classify("[21:58:24] Error: hpk_maxsize is deprecated, use hpk_max_size")).toBeUndefined();
    expect(
      classify("[21:58:24] Error: Could not get TCP/IPv6 address, Invalid hostname: 'webxash3d.3000'"),
    ).toBeUndefined();
    expect(classify("[21:58:25] Warning: unexpected end of sprites/hud.txt (215 should be 190)")).toBeUndefined();
  });
});
