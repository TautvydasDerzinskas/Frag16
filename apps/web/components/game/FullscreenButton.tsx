"use client";

// Full screen for the game: a button in the top-right corner, shown only while the page isn't full screen, and a
// keyboard shortcut (Alt+Enter, as in PC games) that toggles it from anywhere in the game. Either keeps Esc for the
// game where the browser allows it (lib/game/fullscreen).
import { useEffect, useSyncExternalStore } from "react";
import { toggleFullscreen } from "../../lib/game/fullscreen";
import { FullscreenIcon } from "../Icons";
import css from "./GameScreen.module.scss";

/** Whether the corner button shows: the browser can go full screen and the page isn't already. */
export const showFullscreenButton = (enabled: boolean, current: Element | null): boolean => enabled && current === null;

type Keys = Pick<KeyboardEvent, "code" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey">;

/** Alt+Enter (Option+Return on a Mac), with no other modifier. */
export const isFullscreenShortcut = (e: Keys): boolean =>
  (e.code === "Enter" || e.code === "NumpadEnter") && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey;

/** The shortcut as the keyboard labels it. */
export const fullscreenShortcutLabel = (mac: boolean): string => (mac ? "⌥ Return" : "Alt+Enter");

const isMac = () =>
  /mac/i.test(
    (navigator as Navigator & { userAgentData?: { platform: string } }).userAgentData?.platform ?? navigator.platform,
  );

const subscribe = (changed: () => void) => {
  document.addEventListener("fullscreenchange", changed);
  return () => document.removeEventListener("fullscreenchange", changed);
};

/** Whether the page is full screen now. */
export const useIsFullscreen = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => document.fullscreenElement !== null,
    () => false,
  );

export function FullscreenButton({ onEnter }: { onEnter?: () => void }) {
  const show = useSyncExternalStore(
    subscribe,
    () => showFullscreenButton(document.fullscreenEnabled, document.fullscreenElement),
    () => false,
  );
  // Alt+Enter toggles full screen; neither our screens nor the game see the key. Registered on the window ahead of the
  // in-game key handler, which mounts later.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isFullscreenShortcut(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) void toggleFullscreen().then(() => document.fullscreenElement && onEnter?.());
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [onEnter]);
  if (!show) return null;
  const shortcut = fullscreenShortcutLabel(isMac());
  const enter = () => void toggleFullscreen().then(() => document.fullscreenElement && onEnter?.());
  return (
    <button
      type="button"
      className={css.fullscreen}
      onClick={enter}
      aria-label="Full screen"
      aria-keyshortcuts="Alt+Enter"
      title={`Full screen (${shortcut})`}
    >
      <FullscreenIcon />
      <kbd>{shortcut}</kbd>
    </button>
  );
}
