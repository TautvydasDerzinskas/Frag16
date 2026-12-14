import { describe, expect, it } from "vitest";
import { classify, describeRejection } from "./console";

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

  // Xash3D FWGS's SV_RejectConnection, as the engine logs it from both the error message and the remote print.
  it("notices a full server turning the join down", () => {
    expect(classify("^1Server was reject the connection:^7 server is full")).toEqual({
      kind: "rejected",
      why: "full",
      reason: "server is full",
    });
    expect(classify("[22:31:05] ^1Server was reject the connection:^7 server is full\n")).toEqual({
      kind: "rejected",
      why: "full",
      reason: "server is full",
    });
    // A GoldSrc server's own words, and the wording should the engine ever fix its grammar.
    expect(classify("Server is full.")).toEqual({ kind: "rejected", why: "full", reason: "Server is full." });
    expect(classify("Server rejected the connection: Server is full")).toMatchObject({ why: "full" });
  });

  it("tells a server too busy with joins from one address from other refusals", () => {
    expect(classify("^1Server was reject the connection:^7 too many connections from your address")).toEqual({
      kind: "rejected",
      why: "busy",
      reason: "too many connections from your address",
    });
    expect(classify("^1Server was reject the connection:^7 invalid password")).toEqual({
      kind: "rejected",
      why: "other",
      reason: "invalid password",
    });
    expect(classify("^1Server was reject the connection:^7 Connection rejected by game")).toMatchObject({
      why: "other",
    });
  });

  it("says why the server turned the join down, in its words when it has its own", () => {
    expect(describeRejection("full", "server is full")).toBe("The server is full.");
    expect(describeRejection("busy", "too many connections from your address")).toBe(
      "Too many players are joining the server at once.",
    );
    expect(describeRejection("other", "invalid password")).toBe("The server turned the join down: invalid password.");
    expect(describeRejection("other", "You are banned. ")).toBe("The server turned the join down: You are banned.");
    expect(describeRejection("other", "")).toBe("The server turned the join down.");
  });

  it("leaves the lines around a refusal alone", () => {
    expect(classify("Remote message from 10.0.0.1:27015:")).toBeUndefined();
    expect(classify("^3Server message^7")).toBeUndefined();
    // A player saying it in chat isn't the server refusing anyone.
    expect(classify("Rookie : the server is full again")).toBeUndefined();
  });

  it("ends the match when the server stops answering, which the engine says only once", () => {
    expect(classify("[07:01:02] Server connection timed out.")).toEqual({
      kind: "disconnected",
      reason: "The server stopped answering.",
    });
  });

  it("ends the match on a kick, saying why in the server's words", () => {
    expect(classify('[07:01:02] You were kicked from the game with message: "Player idle"')).toEqual({
      kind: "disconnected",
      reason: "The server kicked you for being idle.",
    });
    expect(classify('You were kicked from the game with message: "Kicked by Rookie."')).toEqual({
      kind: "disconnected",
      reason: "Kicked by Rookie.",
    });
    expect(
      classify(
        'You were kicked from the game with message: "Your team voted you off. You can come back in 5 minutes."',
      ),
    ).toEqual({ kind: "disconnected", reason: "Your team voted you off. You can come back in 5 minutes." });
    expect(classify('You were kicked from the game with message: "Server restarting"')).toEqual({
      kind: "disconnected",
      reason: "Server restarting.",
    });
    expect(classify("You were kicked from the game")).toEqual({
      kind: "disconnected",
      reason: "The server kicked you.",
    });
    // Another player's kick, told to everyone, and a player quoting one in chat, end nothing.
    expect(classify('Rookie was kicked with message: "Player idle"')).toBeUndefined();
    expect(classify('Rookie : You were kicked from the game with message: "lol"')).toBeUndefined();
  });

  it("tells a map change, where the engine reconnects, from leaving", () => {
    expect(classify("reconnecting...")).toEqual({ kind: "reconnecting" });
    expect(classify("[07:01:02] reconnecting...")).toEqual({ kind: "reconnecting" });
    expect(classify("Rookie : reconnecting...")).toBeUndefined();
  });

  it("ignores ordinary engine errors that don't stop a join", () => {
    expect(classify("[21:58:24] Error: hpk_maxsize is deprecated, use hpk_max_size")).toBeUndefined();
    expect(
      classify("[21:58:24] Error: Could not get TCP/IPv6 address, Invalid hostname: 'webxash3d.3000'"),
    ).toBeUndefined();
    expect(classify("[21:58:25] Warning: unexpected end of sprites/hud.txt (215 should be 190)")).toBeUndefined();
  });
});
