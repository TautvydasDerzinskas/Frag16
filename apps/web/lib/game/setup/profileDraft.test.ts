import { describe, expect, it } from "vitest";
import { checkDraft, draftPassword, editDraft, newDraft, sentInClear } from "./profileDraft";
import { newProfile, type PlayerProfile } from "./profiles";

const dad = newProfile("dad", "Dad", [], 1);
const kid: PlayerProfile = { ...newProfile("kid", "Kiddo", [dad], 2), password: { kind: "saved", value: "hunter2" } };

describe("the profile editor's form", () => {
  it("starts a new profile with no name, a colour of its own and no password", () => {
    expect(newDraft([dad, kid])).toEqual({
      name: "",
      avatar: { kind: "initials", colour: "rust" },
      password: "",
      ask: false,
      copy: false,
    });
  });

  it("starts from what a profile keeps", () => {
    expect(editDraft(kid)).toMatchObject({ name: "Kiddo", avatar: kid.avatar, password: "hunter2", ask: false });
    expect(editDraft({ ...dad, password: { kind: "ask" } })).toMatchObject({ password: "", ask: true });
  });

  it("says what's wrong with the name and the password", () => {
    const fine = { ...newDraft([]), name: "Nan" };
    expect(checkDraft(fine, [dad, kid])).toEqual({ name: undefined, taken: false, password: undefined, ok: true });
    expect(checkDraft({ ...fine, name: "ab" }, [dad]).ok).toBe(false);
    expect(checkDraft({ ...fine, password: "abc" }, [dad])).toMatchObject({ password: expect.any(String), ok: false });
    expect(checkDraft({ ...fine, password: 'say"' }, [dad]).ok).toBe(false);
    // A password that's asked for each time isn't checked here: nothing is kept.
    expect(checkDraft({ ...fine, password: "abc", ask: true }, [dad]).ok).toBe(true);
  });

  it("warns, without stopping it, when another profile has the name", () => {
    const draft = { ...editDraft(kid), name: "dad" };
    expect(checkDraft(draft, [dad, kid], "kid")).toMatchObject({ taken: true, ok: true });
    expect(checkDraft(editDraft(dad), [dad, kid], "dad").taken).toBe(false);
  });

  it("keeps the password the form says", () => {
    const draft = newDraft([]);
    expect(draftPassword(draft)).toEqual({ kind: "none" });
    expect(draftPassword({ ...draft, password: "hunter2" })).toEqual({ kind: "saved", value: "hunter2" });
    expect(draftPassword({ ...draft, password: "hunter2", ask: true })).toEqual({ kind: "ask" });
  });

  it("tells when a password would cross the network unencrypted", () => {
    expect(sentInClear("http://192.168.1.20:8080/play/")).toBe(true);
    expect(sentInClear("http://cs.example/play/")).toBe(true);
    expect(sentInClear("https://cs.example/play/")).toBe(false);
    expect(sentInClear("http://localhost:8080/play/")).toBe(false);
    expect(sentInClear("http://127.0.0.1:8080/play/")).toBe(false);
    expect(sentInClear("http://[::1]:8080/play/")).toBe(false);
    expect(sentInClear("not a url")).toBe(false);
  });
});
