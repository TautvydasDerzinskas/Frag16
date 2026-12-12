// Decides when a join has stalled. The engine's own file downloads (files the server uses that the manifest didn't
// list) are slow and uneven: 1 to 30 s per file was measured on a War3FT server, so while they run the join waits
// longer between signs of progress than it does otherwise.

export const STALL_MS = 30_000;
export const DOWNLOAD_STALL_MS = 90_000;

export type JoinStep = "connect" | "connected" | "verifying" | "downloaded" | "loading";

export class JoinWatch {
  private last: number;
  private limit = STALL_MS;

  constructor(now: number) {
    this.last = now;
  }

  progress(step: JoinStep, now: number): void {
    this.last = now;
    if (step === "verifying" || step === "downloaded") this.limit = DOWNLOAD_STALL_MS;
    else if (step === "loading") this.limit = STALL_MS;
  }

  stalled(now: number): boolean {
    return now - this.last > this.limit;
  }
}
