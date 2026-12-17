// The Chromium switches the client sets before the app is ready (main.ts). Kept apart so they are listed in one place.

export const CHROMIUM_SWITCHES: readonly string[] = [
  // The game keeps its pace while the window is behind another one: Chromium would slow its timers and frames.
  "disable-renderer-backgrounding",
  "disable-background-timer-throttling",
  "disable-backgrounding-occluded-windows",
  // On a computer with a built-in and a separate GPU (many Windows laptops, older MacBook Pros), the game runs on the
  // separate, faster one: otherwise Chromium's GPU process takes the one the system picks, often the built-in one. With
  // one GPU it changes nothing.
  "force_high_performance_gpu",
];
