import { describe, expect, it } from "vitest";
import { playPassword } from "./playPassword";
import { NO_PASSWORD, type Password } from "./profiles";

const saved: Password = { kind: "saved", value: "previous" };
const ask: Password = { kind: "ask" };

describe("the password in Before you play", () => {
  it("uses a saved password without rewriting an untouched profile", () => {
    expect(playPassword(saved)).toMatchObject({
      field: { value: "previous", remember: true },
      send: "previous",
      keep: undefined,
    });
  });
  it.each([NO_PASSWORD, ask])("allows an optional single join with a $kind profile", (current) => {
    expect(playPassword(current).send).toBeUndefined();
    expect(playPassword(current, { value: "once", remember: false })).toMatchObject({ send: "once", keep: undefined });
  });
  it("uses the new value immediately and only keeps it on request", () => {
    expect(playPassword(saved, { value: "once", remember: false })).toMatchObject({ send: "once", keep: NO_PASSWORD });
    expect(playPassword(ask, { value: "next", remember: true })).toMatchObject({
      send: "next",
      keep: { kind: "saved", value: "next" },
    });
  });
  it("clears a saved password when left blank", () => {
    expect(playPassword(saved, { value: "", remember: true })).toMatchObject({
      send: undefined,
      problem: undefined,
      keep: NO_PASSWORD,
    });
  });
  it.each(["abc", 'bad"', "bad\\", "x".repeat(33)])(
    "rejects invalid input without falling back to the saved value",
    (value) => {
      expect(playPassword(saved, { value, remember: true })).toMatchObject({
        problem: expect.any(String),
        send: undefined,
        keep: undefined,
      });
    },
  );
});
