import { describe, expect, it } from "vitest";
import { HOLD_SCORE, RELEASE_SCORE, holdScoreButton } from "./scoreButton";

describe("the score button", () => {
  it("is held with +score, which only presses the button, and let go with -score", () => {
    const sent: string[] = [];
    const release = holdScoreButton((text) => sent.push(text));
    expect(sent).toEqual(["+score"]);
    release();
    expect(sent).toEqual(["+score", "-score"]);
    // Not +showscores: that one opens the game's own scoreboard.
    expect([HOLD_SCORE, RELEASE_SCORE]).not.toContain("+showscores");
  });

  it("lets go quietly once the engine has stopped", () => {
    const release = holdScoreButton((text) => {
      if (text === RELEASE_SCORE) throw new Error("Aborted");
    });
    expect(release).not.toThrow();
  });
});
