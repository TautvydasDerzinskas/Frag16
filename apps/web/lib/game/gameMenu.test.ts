import { describe, expect, it } from "vitest";
import { SPEC } from "./engine/spectator";
import { escapeIn, leftBy, matchLine, menuFocus, menuItems, menuNote, pictureFocus } from "./gameMenu";
import { initialState } from "./match/state";

describe("the Esc menu's items", () => {
  const plain = { fullscreen: false, picture: false, admin: false, invite: false, quit: false };

  it("always has Resume first and Leave server", () => {
    expect(menuItems(plain)).toEqual(["resume", "fullscreen", "leave"]);
  });

  it("offers full screen out of it, and the way out while in it", () => {
    expect(menuItems({ ...plain, fullscreen: true })).toEqual(["resume", "exitFullscreen", "leave"]);
  });

  it("leaves full screen out where the browser has none for pages", () => {
    expect(menuItems({ ...plain, fullscreen: null })).toEqual(["resume", "leave"]);
  });

  it("adds the admin bar for admins, the invite link where the client has one, and Quit in the app, in order", () => {
    expect(menuItems({ fullscreen: false, picture: true, admin: true, invite: true, quit: true })).toEqual([
      "resume",
      "fullscreen",
      "picture",
      "admin",
      "invite",
      "leave",
      "quit",
    ]);
    expect(menuItems({ ...plain, invite: true })).toEqual(["resume", "fullscreen", "invite", "leave"]);
  });
});

describe("the line under the Esc menu", () => {
  it("says the browser took Esc where it keeps it, and that holding Esc left where the page keeps it", () => {
    expect(menuNote({ fullscreen: false, locksEsc: false, left: leftBy(false) })).toBe("browserTookEsc");
    expect(menuNote({ fullscreen: false, locksEsc: false, left: leftBy(true) })).toBe("heldEsc");
  });

  it("says how to leave full screen while the page keeps Esc in it", () => {
    expect(menuNote({ fullscreen: true, locksEsc: true, left: null })).toBe("holdToLeave");
    // Without the lock, Esc couldn't have opened the menu in full screen: nothing to say.
    expect(menuNote({ fullscreen: true, locksEsc: false, left: null })).toBeNull();
  });

  it("says nothing in a window the player chose", () => {
    expect(menuNote({ fullscreen: false, locksEsc: false, left: null })).toBeNull();
  });

  it("goes by now, not by how full screen ended before", () => {
    // Full screen again from the menu, with the old reason still about.
    expect(menuNote({ fullscreen: true, locksEsc: true, left: "browser" })).toBe("holdToLeave");
  });
});

describe("focus in the Esc menu", () => {
  it("steps through the items with the arrows, round the ends", () => {
    expect(menuFocus("ArrowDown", false, 0, 4)).toBe(1);
    expect(menuFocus("ArrowRight", false, 3, 4)).toBe(0);
    expect(menuFocus("ArrowUp", false, 0, 4)).toBe(3);
    expect(menuFocus("ArrowLeft", false, 2, 4)).toBe(1);
  });

  it("jumps to the ends with Home and End", () => {
    expect(menuFocus("Home", false, 2, 4)).toBe(0);
    expect(menuFocus("End", false, 0, 4)).toBe(3);
  });

  it("keeps Tab inside the menu", () => {
    expect(menuFocus("Tab", false, 3, 4)).toBe(0);
    expect(menuFocus("Tab", true, 0, 4)).toBe(3);
  });

  it("starts from the first or the last when nothing in the menu has focus", () => {
    expect(menuFocus("ArrowDown", false, -1, 4)).toBe(0);
    expect(menuFocus("ArrowUp", false, -1, 4)).toBe(3);
    expect(menuFocus("Tab", true, -1, 4)).toBe(3);
  });

  it("leaves other keys, and an empty menu, alone", () => {
    expect(menuFocus("Enter", false, 0, 4)).toBeNull();
    expect(menuFocus("KeyW", false, 0, 4)).toBeNull();
    expect(menuFocus("ArrowDown", false, -1, 0)).toBeNull();
  });
});

describe("the Esc menu's live line", () => {
  const now = 1_000_000;
  const match = initialState();
  const state = {
    ...match,
    hud: { ...match.hud, roundEndsAt: now + 142_000 },
    teams: { T: 3, CT: 5 },
  };

  it("uses the same warmup countdown as the HUD", () => {
    expect(matchLine({ ...state, hud: { ...state.hud, warmupSeconds: 81 } }, now).clock).toBe("WARMUP 1:21");
  });

  it("has the round clock, the score and our health while we play", () => {
    expect(matchLine(state, now)).toEqual({
      clock: "2:22",
      sides: [
        { name: "T", score: 3 },
        { name: "CT", score: 5 },
      ],
      health: 100,
    });
  });

  it("leaves the health out while dead or watching", () => {
    expect(matchLine({ ...state, hud: { ...state.hud, health: 0 } }, now).health).toBeNull();
    expect(matchLine({ ...state, spectator: { ...state.spectator, mode: SPEC.inEye } }, now).health).toBeNull();
  });

  it("names Zombie Plague's sides as it does", () => {
    const zombie = { ...state, zombie: {} } as typeof state;
    expect(matchLine(zombie, now).sides.map((s) => s.name)).toEqual(["Zombies", "Humans"]);
  });
});

describe("the Picture item", () => {
  const plain = { fullscreen: false, picture: false, admin: false, invite: false, quit: false };
  it("comes after full screen and before the admin bar, only when the game runs", () => {
    expect(menuItems({ ...plain, picture: true })).toEqual(["resume", "fullscreen", "picture", "leave"]);
    expect(menuItems({ ...plain, picture: true, admin: true })).toEqual([
      "resume",
      "fullscreen",
      "picture",
      "admin",
      "leave",
    ]);
  });
});

describe("keys in the Picture panel", () => {
  it("moves between the controls with Up, Down and Tab, round the ends", () => {
    expect(pictureFocus("ArrowDown", false, 0, 3)).toBe(1);
    expect(pictureFocus("ArrowDown", false, 2, 3)).toBe(0);
    expect(pictureFocus("ArrowUp", false, 0, 3)).toBe(2);
    expect(pictureFocus("Tab", false, 2, 3)).toBe(0);
    expect(pictureFocus("Tab", true, 0, 3)).toBe(2);
  });

  it("leaves the horizontal arrows, Home, End and Page keys to the slider", () => {
    for (const key of ["ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"])
      expect(pictureFocus(key, false, 0, 3)).toBeNull();
  });

  it("has Esc go back to the tiles, and close the menu from them", () => {
    expect(escapeIn(true)).toBe("back");
    expect(escapeIn(false)).toBe("toggle");
  });
});
