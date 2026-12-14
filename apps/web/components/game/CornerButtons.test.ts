import { describe, expect, it } from "vitest";
import { cornerChips, fullscreenShortcutLabel, isFullscreenShortcut } from "./CornerButtons";

const keys = { code: "Enter", altKey: true, ctrlKey: false, metaKey: false, shiftKey: false };

describe("the corner buttons", () => {
  const at = { fullscreen: false, canFullscreen: true, menu: true };

  it("shows Menu and Full screen while the game is in a window", () => {
    expect(cornerChips(at)).toEqual({ menu: true, fullscreen: true });
  });

  it("shows neither while the page is full screen", () => {
    expect(cornerChips({ ...at, fullscreen: true })).toEqual({ menu: false, fullscreen: false });
  });

  it("keeps Menu where the browser can't go full screen, as on an iPhone", () => {
    expect(cornerChips({ ...at, canFullscreen: false })).toEqual({ menu: true, fullscreen: false });
  });

  it("shows only Full screen while there's no menu to open, as while the map loads", () => {
    expect(cornerChips({ ...at, menu: false })).toEqual({ menu: false, fullscreen: true });
  });
});

describe("full screen", () => {
  it("toggles on Alt+Enter alone, from either Enter key", () => {
    expect(isFullscreenShortcut(keys)).toBe(true);
    expect(isFullscreenShortcut({ ...keys, code: "NumpadEnter" })).toBe(true);
    // Plain Enter sends chat; other modifiers belong to the browser or the system.
    expect(isFullscreenShortcut({ ...keys, altKey: false })).toBe(false);
    expect(isFullscreenShortcut({ ...keys, ctrlKey: true })).toBe(false);
    expect(isFullscreenShortcut({ ...keys, metaKey: true })).toBe(false);
    expect(isFullscreenShortcut({ ...keys, shiftKey: true })).toBe(false);
    expect(isFullscreenShortcut({ ...keys, code: "KeyF" })).toBe(false);
  });

  it("names the shortcut as the keyboard labels it", () => {
    expect(fullscreenShortcutLabel(false)).toBe("Alt+Enter");
    expect(fullscreenShortcutLabel(true)).toBe("⌥ Return");
  });
});
