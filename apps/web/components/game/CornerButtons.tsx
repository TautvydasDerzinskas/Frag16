"use client";

// The game's top-right corner while the page isn't full screen (design/pause-menu.html, corner option 1, glass
// chips): Menu, which opens the Esc menu, and Full screen, each with its key. However full screen ended (Esc, the
// browser's own controls, our Exit full screen), they're the way back. They hide while the menu is open, and dim
// while the game has the mouse, when they can't be clicked anyway. Alt+Enter (as in PC games) toggles full screen from
// anywhere in the game, the menu included. Either way keeps Esc for the game where the browser allows it
// (lib/game/fullscreen). The desktop app keeps its window full screen, so it shows none of this.
import { useEffect, useSyncExternalStore } from "react";
import { toggleFullscreen } from "../../lib/game/fullscreen";
import { FullscreenIcon, MenuIcon } from "../Icons";
import css from "./GameScreen.module.scss";

export type CornerChips = { menu: boolean; fullscreen: boolean };

/**
 * Which chips show. None while the page is full screen. Menu while there is a menu to open (in the match); Full
 * screen where the browser can go full screen (not Safari on an iPhone).
 */
export const cornerChips = (at: { fullscreen: boolean; canFullscreen: boolean; menu: boolean }): CornerChips => ({
  menu: !at.fullscreen && at.menu,
  fullscreen: !at.fullscreen && at.canFullscreen,
});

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

/** The shortcut as this computer's keyboard labels it. */
export const fullscreenKeys = (): string => fullscreenShortcutLabel(isMac());

const onFullscreenChange = (changed: () => void) => {
  document.addEventListener("fullscreenchange", changed);
  return () => document.removeEventListener("fullscreenchange", changed);
};

const onPointerLockChange = (changed: () => void) => {
  document.addEventListener("pointerlockchange", changed);
  return () => document.removeEventListener("pointerlockchange", changed);
};

/** Whether the page is full screen now. */
export const useIsFullscreen = (): boolean =>
  useSyncExternalStore(
    onFullscreenChange,
    () => document.fullscreenElement !== null,
    () => false,
  );

/** Whether the game has the mouse now. */
const useMouseTaken = (): boolean =>
  useSyncExternalStore(
    onPointerLockChange,
    () => document.pointerLockElement !== null,
    () => false,
  );

type Props = {
  /** Full screen began from the chip or Alt+Enter. */
  onEnter?: () => void;
  /** Opens the Esc menu; without it, as while the map loads, there's no Menu chip. */
  onMenu?: () => void;
  /** Keeps the chips out of sight, as while the Esc menu is open, and the shortcut working. */
  hidden?: boolean;
};

export function CornerButtons({ onEnter, onMenu, hidden = false }: Props) {
  const canFullscreen = useSyncExternalStore(
    onFullscreenChange,
    () => document.fullscreenEnabled,
    () => false,
  );
  const fullscreen = useIsFullscreen();
  const taken = useMouseTaken();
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
  const chips = cornerChips({ fullscreen, canFullscreen, menu: onMenu !== undefined });
  if (hidden || (!chips.menu && !chips.fullscreen)) return null;
  const shortcut = fullscreenShortcutLabel(isMac());
  const enter = () => void toggleFullscreen().then(() => document.fullscreenElement && onEnter?.());
  return (
    <div className={css.corner} data-taken={taken || undefined}>
      {chips.menu && (
        <button
          type="button"
          className={css.chip}
          onClick={onMenu}
          aria-label="Menu"
          aria-haspopup="dialog"
          aria-keyshortcuts="Escape"
          title="Menu (Esc)"
        >
          <MenuIcon />
          <span>Menu</span>
          <kbd>Esc</kbd>
        </button>
      )}
      {chips.fullscreen && (
        <button
          type="button"
          className={css.chip}
          onClick={enter}
          aria-label="Full screen"
          aria-keyshortcuts="Alt+Enter"
          title={`Full screen (${shortcut})`}
        >
          <FullscreenIcon />
          <span>Full screen</span>
          <kbd>{shortcut}</kbd>
        </button>
      )}
    </div>
  );
}
