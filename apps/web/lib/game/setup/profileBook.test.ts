import { describe, expect, it } from "vitest";
import { adminKeyName } from "../adminKey";
import { keepFps, keepPicture, memoryStorage, openProfileBook } from "./profileBook";
import { MAX_PROFILES, newProfile } from "./profiles";
import { addProfile, pictureKey } from "./profileStore";
import { defaultSetup, withProfile } from "./setup";

const PICTURE = "data:image/png;base64,iVBORw0KGgo=";
const ASK = { kind: "ask" } as const;
const NONE = { kind: "none" } as const;

function household() {
  const local = memoryStorage();
  const dad = newProfile("dad", "Dad", [], 1);
  addProfile(local, dad);
  addProfile(local, newProfile("kid", "Kiddo", [dad], 2));
  let time = 100;
  const open = (session = memoryStorage()) => openProfileBook({ local, session, server: "server", now: () => time++ });
  return { local, open };
}

describe("a page's profile book", () => {
  it("lists the profiles, and which one this tab plays as", () => {
    const { open } = household();
    const book = open();
    expect(book.list().map((p) => p.setup.name)).toEqual(["Dad", "Kiddo"]);
    // A new tab hasn't chosen: the page asks who's playing, starting from the profile played last.
    expect(book.tab()).toEqual({ profile: book.list()[1], chosen: false });
    book.choose("dad");
    expect(book.tab()).toEqual({ profile: book.list()[0], chosen: true });
  });

  it("keeps each tab's choice to itself", () => {
    const { open } = household();
    const tabA = open();
    const tabB = open();
    tabA.choose("dad");
    tabB.choose("kid");
    expect(tabA.tab().profile?.id).toBe("dad");
    expect(tabB.tab().profile?.id).toBe("kid");
  });

  it("adds a profile with what the editor chose, from the defaults or a copied setup", () => {
    const { open } = household();
    const book = open();
    const avatar = { kind: "art" as const, art: "bhop", colour: "rose" as const };
    const fresh = book.add({ name: "  Nan ", avatar, password: ASK })!;
    expect(fresh.setup).toEqual(defaultSetup("Nan"));
    expect(fresh.avatar).toEqual(avatar);
    expect(fresh.password).toEqual(ASK);
    expect(fresh.created).toBe(100);
    const tuned = withProfile(defaultSetup("Dad"), "best");
    const copy = book.add({ name: "Twin", avatar, password: NONE, setup: tuned, picture: PICTURE })!;
    expect(copy.setup).toEqual({ ...tuned, name: "Twin" });
    expect(book.open(copy.id)?.picture).toBe(PICTURE);
    expect(book.list().map((p) => p.id)).toEqual(["dad", "kid", fresh.id, copy.id]);
  });

  it("says when there's no room for another profile", () => {
    const { open } = household();
    const book = open();
    for (let i = book.list().length; i < MAX_PROFILES; i++)
      expect(
        book.add({ name: `Player ${i}`, avatar: { kind: "initials", colour: "sand" }, password: NONE }),
      ).toBeDefined();
    expect(
      book.add({ name: "One more", avatar: { kind: "initials", colour: "sand" }, password: NONE }),
    ).toBeUndefined();
  });

  it("opens a profile to play, without a picture spray whose picture is gone", () => {
    const { local, open } = household();
    const book = open();
    book.save("kid", { setup: { ...defaultSetup("Kiddo"), spray: { kind: "picture" } } }, PICTURE);
    expect(book.open("kid")).toMatchObject({ setup: { spray: { kind: "picture" } }, picture: PICTURE });
    local.removeItem(pictureKey("kid"));
    expect(book.open("kid")).toMatchObject({ setup: { spray: defaultSetup("").spray }, picture: null });
    expect(book.open("gone")).toBeUndefined();
  });

  it("saves only what it's given, and the picture only when one is", () => {
    const { open } = household();
    const book = open();
    book.save("dad", { setup: defaultSetup("Dad") }, PICTURE);
    book.save("dad", { password: { kind: "saved", value: "hunter2" } });
    expect(book.open("dad")).toMatchObject({
      profile: { password: { kind: "saved", value: "hunter2" } },
      picture: PICTURE,
    });
    book.save("dad", { used: 5 }, null);
    expect(book.open("dad")?.picture).toBeNull();
    expect(book.save("gone", { used: 5 }, PICTURE)).toBeUndefined();
  });

  it("keeps the FPS counter's switch from the game, changing nothing else another tab kept", () => {
    const { open } = household();
    const here = open();
    const there = open();
    there.save("dad", {
      setup: { ...defaultSetup("Dad"), crosshair: { ...defaultSetup("Dad").crosshair, size: "large" } },
    });
    expect(keepFps(here, "dad", true)).toBe(true);
    expect(here.open("dad")?.setup).toMatchObject({ fps: true, crosshair: { size: "large" } });
    expect(keepFps(here, "dad", false)).toBe(true);
    expect(here.open("dad")?.setup.fps).toBe(false);
    expect(keepFps(here, "gone", true)).toBe(false);
  });

  it("keeps a picture changed in the game, and the rest of the setup", () => {
    const { open } = household();
    const book = open();
    book.save("dad", { setup: { ...defaultSetup("Dad"), fps: true } });
    expect(keepPicture(book, "dad", { brightness: 0.5, gamma: 2.4, frameRate: "screen" })).toBe(true);
    expect(book.open("dad")?.setup).toMatchObject({
      fps: true,
      picture: { brightness: 0.5, gamma: 2.4, frameRate: "screen" },
    });
    expect(keepPicture(book, "gone", defaultSetup("x").picture)).toBe(false);
  });

  it("gives each profile its own admin secret, which goes with it", () => {
    const { local, open } = household();
    const book = open();
    const dad = book.adminKey("dad");
    expect(book.adminKey("dad")).toBe(dad);
    expect(book.adminKey("kid")).not.toBe(dad);
    expect(local.getItem(adminKeyName("server", "dad"))).toBe(dad);
    book.remove("dad");
    expect(local.getItem(adminKeyName("server", "dad"))).toBeNull();
    expect(book.list().map((p) => p.id)).toEqual(["kid"]);
  });

  it("passes on changes from other tabs", () => {
    const { local } = household();
    let listener = () => {};
    const book = openProfileBook({
      local,
      session: memoryStorage(),
      server: "server",
      watch: (onChange) => {
        listener = onChange;
        return () => (listener = () => {});
      },
    });
    let calls = 0;
    const stop = book.watch(() => calls++);
    listener();
    stop();
    listener();
    expect(calls).toBe(1);
    // Without a way to hear other tabs, watching does nothing.
    expect(() =>
      openProfileBook({ local, session: memoryStorage(), server: "server" }).watch(() => {})(),
    ).not.toThrow();
  });
});
