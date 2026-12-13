// Spots the engine's resource check ("Verifying and downloading resources...") looping. When a file the
// server precaches is missing and the engine can't download it, the engine repeats the check in one synchronous
// loop, leaking memory each pass until it aborts (OOM) after about 800 passes and 25 seconds of a frozen page.
// JavaScript can't wait inside that loop or end it (throwing from the print hook and re-entering the engine were
// both tried), so this only recognises it, to tell the player which files were missing instead of "Aborted(OOM)".
// The session avoids the loop by leaving the engine's downloader on.

export type ResourceVerdict = { kind: "continue" } | { kind: "stop"; reason: string };

export type ResourceCheckLimits = {
  /** Checks allowed within `windowMs` before it counts as a loop. A real join makes one per map. */
  maxPasses: number;
  windowMs: number;
};

export class ResourceCheck {
  private readonly passes: number[] = [];
  private readonly missing = new Set<string>();

  constructor(private readonly limits: ResourceCheckLimits = { maxPasses: 15, windowMs: 10_000 }) {}

  /** The engine couldn't load `name` (relative to the game folders). Named in the reason if it stops. */
  missingFile(name: string): void {
    this.missing.add(name.toLowerCase());
  }

  /** One check, at `now` (milliseconds). */
  pass(now: number): ResourceVerdict {
    this.passes.push(now);
    while (this.passes.length && now - (this.passes[0] ?? now) > this.limits.windowMs) this.passes.shift();
    if (this.passes.length <= this.limits.maxPasses) return { kind: "continue" };
    const names = [...this.missing].sort();
    const list = names.slice(0, 3).join(", ") + (names.length > 3 ? ` and ${names.length - 3} more` : "");
    return {
      kind: "stop",
      reason: names.length
        ? `The server uses files the game couldn't get: ${list}.`
        : "The game kept checking the server's files and never finished.",
    };
  }
}
