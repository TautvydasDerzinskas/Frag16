import { describe, expect, it } from "vitest";
import { fullscreenControl, type FullscreenHost, type KeyboardLock, LOCKED_KEYS } from "./fullscreen";

/** A page that goes full screen when asked, unless told to refuse, and a keyboard that records its locks. */
function page(options: { refuse?: boolean; keyboard?: boolean; lockFails?: boolean } = {}) {
  const changed: (() => void)[] = [];
  const locks: (string[] | undefined)[] = [];
  let unlocks = 0;
  const doc = {
    fullscreenElement: null as Element | null,
    documentElement: {
      requestFullscreen: async () => {
        if (options.refuse) throw new TypeError("Permissions check failed");
        doc.fullscreenElement = {} as Element;
        for (const f of changed) f();
      },
    },
    exitFullscreen: async () => {
      doc.fullscreenElement = null;
      for (const f of changed) f();
    },
    addEventListener: (_type: "fullscreenchange", f: () => void) => {
      changed.push(f);
    },
  };
  const keyboard: KeyboardLock = {
    lock: async (keys) => {
      if (options.lockFails) throw new DOMException("Not in full screen", "InvalidStateError");
      locks.push(keys);
    },
    unlock: () => {
      unlocks += 1;
    },
  };
  const host: FullscreenHost = { document: doc, keyboard: options.keyboard === false ? undefined : keyboard };
  /** The player leaves full screen some other way than ours: Esc, or the browser's own controls. */
  const leaveByBrowser = () => {
    doc.fullscreenElement = null;
    for (const f of changed) f();
  };
  return { doc, host, locks, unlocks: () => unlocks, leaveByBrowser };
}

describe("full screen", () => {
  it("keeps Esc for the page as it enters full screen", async () => {
    const p = page();
    const full = fullscreenControl(p.host);
    await full.toggle();
    expect(p.doc.fullscreenElement).not.toBeNull();
    expect(p.locks).toEqual([LOCKED_KEYS]);
    expect(LOCKED_KEYS).toEqual(["Escape"]);
    expect(full.locksEsc).toBe(true);
  });

  it("still enters where the browser can't keep Esc for the page", async () => {
    const none = page({ keyboard: false });
    const full = fullscreenControl(none.host);
    await full.toggle();
    expect(none.doc.fullscreenElement).not.toBeNull();
    expect(full.locksEsc).toBe(false);
    const refused = page({ lockFails: true });
    const lockless = fullscreenControl(refused.host);
    await expect(lockless.toggle()).resolves.toBeUndefined();
    expect(refused.doc.fullscreenElement).not.toBeNull();
    expect(lockless.locksEsc).toBe(false);
  });

  it("asks for no lock when the browser refuses full screen", async () => {
    const p = page({ refuse: true });
    const full = fullscreenControl(p.host);
    await expect(full.toggle()).resolves.toBeUndefined();
    expect(p.locks).toEqual([]);
    expect(full.locksEsc).toBe(false);
  });

  it("tells our own way out of full screen from the player's", async () => {
    const p = page();
    const full = fullscreenControl(p.host);
    const left: boolean[] = [];
    const stop = full.onLeave((ours) => left.push(ours));
    await full.toggle();
    // Our Exit full screen, or Alt+Enter: Esc goes back to the browser on the way out.
    await full.toggle();
    expect(p.unlocks()).toBe(1);
    expect(left).toEqual([true]);
    // Esc where it isn't kept, holding it where it is, or the browser's own controls.
    await full.toggle();
    p.leaveByBrowser();
    expect(left).toEqual([true, false]);
    expect(full.locksEsc).toBe(false);
    stop();
    await full.toggle();
    await full.toggle();
    expect(left).toEqual([true, false]);
  });

  it("says whether Esc was the page's as full screen ended", async () => {
    const kept = page();
    const full = fullscreenControl(kept.host);
    const left: [boolean, boolean][] = [];
    full.onLeave((ours, locked) => left.push([ours, locked]));
    // Esc was the page's: holding it, or the browser's own controls, ended full screen.
    await full.toggle();
    kept.leaveByBrowser();
    // Our own way out says so too, before Esc goes back to the browser.
    await full.toggle();
    await full.toggle();
    expect(left).toEqual([
      [false, true],
      [true, true],
    ]);
    // Where the browser keeps Esc (Firefox, Safari), a press of it ends full screen.
    const browser = page({ keyboard: false });
    const free = fullscreenControl(browser.host);
    const freeLeft: [boolean, boolean][] = [];
    free.onLeave((ours, locked) => freeLeft.push([ours, locked]));
    await free.toggle();
    browser.leaveByBrowser();
    expect(freeLeft).toEqual([[false, false]]);
  });

  it("forgets our way out once full screen has ended, even with nobody listening then", async () => {
    const p = page();
    const full = fullscreenControl(p.host);
    // Left with Alt+Enter while the game loads, before the game screen listens.
    await full.toggle();
    await full.toggle();
    const left: boolean[] = [];
    full.onLeave((ours) => left.push(ours));
    await full.toggle();
    p.leaveByBrowser();
    expect(left).toEqual([false]);
  });

  it("enters full screen with Esc kept, and leaves a page that's full screen already as it is", async () => {
    const p = page();
    const full = fullscreenControl(p.host);
    await full.enter();
    expect(p.doc.fullscreenElement).not.toBeNull();
    expect(full.locksEsc).toBe(true);
    let asked = 0;
    p.doc.documentElement.requestFullscreen = async () => void asked++;
    const left: boolean[] = [];
    full.onLeave((ours) => left.push(ours));
    await full.enter();
    // Where toggle would have left full screen, enter neither leaves nor asks again.
    expect(p.doc.fullscreenElement).not.toBeNull();
    expect(asked).toBe(0);
    expect(left).toEqual([]);
    expect(p.locks).toEqual([LOCKED_KEYS]);
    expect(p.unlocks()).toBe(0);
  });

  it("stays out of full screen, unlocked, when the browser refuses to enter", async () => {
    const p = page({ refuse: true });
    const full = fullscreenControl(p.host);
    await expect(full.enter()).resolves.toBeUndefined();
    expect(p.doc.fullscreenElement).toBeNull();
    expect(p.locks).toEqual([]);
    expect(full.locksEsc).toBe(false);
  });

  it("doesn't count a refused exit as ours the next time full screen ends", async () => {
    const p = page();
    const full = fullscreenControl(p.host);
    await full.toggle();
    p.doc.exitFullscreen = () => Promise.reject(new TypeError("Not in full screen"));
    await full.toggle();
    const left: boolean[] = [];
    full.onLeave((ours) => left.push(ours));
    p.leaveByBrowser();
    expect(left).toEqual([false]);
  });
});
