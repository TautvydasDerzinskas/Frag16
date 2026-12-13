// The console commands that start a join once the engine is running. Pure, so the order and settings are testable.

/** Commands to run, in order, to join `address` as `name` (already validated). */
export function joinCommands(name: string, address: string): string[] {
  return [
    // The loader put the manifest's files on disk; the engine's own downloader fills any gap (a stock file a plugin
    // precaches, say). Turned off, a gap sends its resource check into a loop that runs out of memory.
    "cl_allowdownload 1",
    // The engine runs in developer mode so its log names what it's doing (see console.ts), and that mode prints its
    // warnings over the game as notify lines. This hides them; the log still gets them. (Its debug lines at the top
    // right, such as "delta frame is too old", aren't notify lines and still show in developer mode.)
    "con_notifytime 0",
    // A number key switches straight to that slot's weapon, without the weapon menu in between.
    "hud_fastswitch 1",
    `name "${name}"`,
    // Tells server plugins that our HUD draws their notices, so they can leave theirs out for us (Outpost's Zombie
    // Plague does). Keys starting with "_" stay on the server; other players never see them.
    "setinfo _hud web",
    `connect ${address}`,
  ];
}
