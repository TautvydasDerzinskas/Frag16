import { describe, expect, it } from "vitest";
import { fullscreenShortcutLabel, isFullscreenShortcut, showFullscreenButton } from "./FullscreenButton";

const keys = { code: "Enter", altKey: true, ctrlKey: false, metaKey: false, shiftKey: false };

describe("full screen", () => {
  it("shows the corner button only while the page isn't full screen, where the browser allows it", () => {
    expect(showFullscreenButton(true, null)).toBe(true);
    expect(showFullscreenButton(true, {} as Element)).toBe(false);
    expect(showFullscreenButton(false, null)).toBe(false);
  });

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
