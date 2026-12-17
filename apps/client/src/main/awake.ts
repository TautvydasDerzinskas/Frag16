// Keeps the screen awake while a match is open (the game page, game.html), so it doesn't dim or go to sleep while the
// player watches a round without touching anything. The launcher lets it sleep as usual. Electron's powerSaveBlocker
// does the keeping (main.ts); this decides when.
import { isGamePage } from "./scheme";

/** The part of Electron's powerSaveBlocker this uses. */
export type SleepBlocker = {
  start(type: "prevent-display-sleep"): number;
  stop(id: number): void;
};

export type ScreenAwake = {
  /** The window now shows `url`: awake on the game page, free to sleep anywhere else. */
  showing(url: string): void;
  /** The page or the window went: the screen may sleep again. */
  release(): void;
};

export function screenAwake(blocker: SleepBlocker): ScreenAwake {
  let id: number | undefined;
  const release = () => {
    if (id === undefined) return;
    blocker.stop(id);
    id = undefined;
  };
  return {
    showing(url) {
      if (!isGamePage(url)) release();
      else id ??= blocker.start("prevent-display-sleep");
    },
    release,
  };
}
