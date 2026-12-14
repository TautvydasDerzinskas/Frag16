import { describe, expect, it } from "vitest";
import { memoryStorage, openProfileBook } from "../../../../web/lib/game/setup/profileBook";
import { newDraft } from "../../../../web/lib/game/setup/profileDraft";
import { MAX_PROFILES } from "../../../../web/lib/game/setup/profiles";
import { defaultSetup, withProfile } from "../../../../web/lib/game/setup/setup";
import { makeProfile, openSettings } from "./profileSettings";

const PICTURE = "data:image/png;base64,iVBORw0KGgo=";

const openBook = () => openProfileBook({ local: memoryStorage(), session: memoryStorage(), server: "client" });

describe("a profile's settings window", () => {
  it("opens a new profile in its settings window, so it's set up before it plays", () => {
    const book = openBook();
    const opened = makeProfile(book, { ...newDraft([]), name: "  Ana ", ask: true }, undefined);
    const [made] = book.list();
    expect(opened).toEqual({ id: made!.id, setup: defaultSetup("Ana"), picture: null });
    expect(made!.password).toEqual({ kind: "ask" });
  });

  it("opens a copy with the settings and spray picture it copied", () => {
    const book = openBook();
    const tuned = { ...withProfile(defaultSetup("Dad"), "best"), spray: { kind: "picture" as const } };
    const dad = book.add({ name: "Dad", avatar: { kind: "initials", colour: "sand" }, password: { kind: "none" } })!;
    book.save(dad.id, { setup: tuned }, PICTURE);
    const opened = makeProfile(book, { ...newDraft(book.list()), name: "Twin", copy: true }, dad);
    expect(opened).toMatchObject({ setup: { ...tuned, name: "Twin" }, picture: PICTURE });
    expect(opened!.id).not.toBe(dad.id);
  });

  it("starts from the defaults when the draft doesn't ask to copy", () => {
    const book = openBook();
    const dad = book.add({ name: "Dad", avatar: { kind: "initials", colour: "sand" }, password: { kind: "none" } })!;
    book.save(dad.id, { setup: withProfile(defaultSetup("Dad"), "best") });
    expect(makeProfile(book, { ...newDraft(book.list()), name: "Kid" }, dad)?.setup).toEqual(defaultSetup("Kid"));
  });

  it("opens nothing when the profile can't be kept", () => {
    const book = openBook();
    for (let i = 0; i < MAX_PROFILES; i++)
      book.add({ name: `Player ${i}`, avatar: { kind: "initials", colour: "sand" }, password: { kind: "none" } });
    expect(makeProfile(book, { ...newDraft(book.list()), name: "One more" }, undefined)).toBeUndefined();
  });

  it("opens a kept profile as it is, and nothing for one that's gone", () => {
    const book = openBook();
    const ana = book.add({ name: "Ana", avatar: { kind: "initials", colour: "sand" }, password: { kind: "none" } })!;
    expect(openSettings(book, ana.id)).toEqual({ id: ana.id, setup: defaultSetup("Ana"), picture: null });
    expect(openSettings(book, "gone")).toBeUndefined();
  });
});
