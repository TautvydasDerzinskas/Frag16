import { describe, expect, it } from "vitest";
import { ResourceCheck } from "./resourceCheck";

describe("resource check loop detection", () => {
  it("lets a normal join through: one check per map, however long the session", () => {
    const check = new ResourceCheck({ maxPasses: 3, windowMs: 1000 });
    for (let map = 0; map < 50; map++) expect(check.pass(map * 60_000)).toEqual({ kind: "continue" });
  });

  it("recognises checks repeating in a loop, naming the files the engine couldn't load", () => {
    const check = new ResourceCheck({ maxPasses: 3, windowMs: 1000 });
    for (const name of [
      "sound/buttons/blip1.wav",
      "sprites/nhth1.spr",
      "sound/debris/beamstart1.wav",
      "sound/items/ammopickup1.wav",
      "SPRITES/nhth1.spr",
    ])
      check.missingFile(name);
    expect([0, 40, 80].map((t) => check.pass(t).kind)).toEqual(["continue", "continue", "continue"]);
    expect(check.pass(120)).toEqual({
      kind: "stop",
      reason:
        "The server uses files the game couldn't get: sound/buttons/blip1.wav, sound/debris/beamstart1.wav, sound/items/ammopickup1.wav and 1 more.",
    });
  });

  it("says so when the engine loops without naming a file", () => {
    const check = new ResourceCheck({ maxPasses: 1, windowMs: 1000 });
    check.pass(0);
    expect(check.pass(10)).toEqual({
      kind: "stop",
      reason: "The game kept checking the server's files and never finished.",
    });
  });

  it("forgets checks older than the window", () => {
    const check = new ResourceCheck({ maxPasses: 2, windowMs: 100 });
    expect([0, 50, 200, 250].map((t) => check.pass(t).kind)).toEqual(["continue", "continue", "continue", "continue"]);
  });
});
