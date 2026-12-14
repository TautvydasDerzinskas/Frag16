// The launcher's words for sizes, progress and ping.
import type { GameFilesStatus } from "../../shared/api";

/** "8.4 MB", or "612 MB" from 10 MB up. */
export function megabytes(bytes: number): string {
  const mb = bytes / 1e6;
  return mb < 10 ? `${mb.toFixed(1)} MB` : `${Math.round(mb)} MB`;
}

/** What a running install says it does, and how far it is, 0 to 1, where it can tell. */
export function installLine(installing: NonNullable<GameFilesStatus["installing"]>): { text: string; done?: number } {
  const { step, progress } = installing;
  const part = progress && progress.total > 0 ? ` · ${megabytes(progress.done)} of ${megabytes(progress.total)}` : "";
  const done = progress && progress.total > 0 ? Math.min(1, progress.done / progress.total) : undefined;
  if (step === "steamcmd") return { text: "Getting SteamCMD from Valve" };
  if (step === "maps") return { text: `Getting Frag16's map pack${part}`, done };
  if (!progress) return { text: "Signing in to Steam anonymously" };
  if (progress.stage === "updating SteamCMD") return { text: `Updating SteamCMD${part}`, done };
  return { text: `Getting the game files from Steam, ${progress.stage}${part}`, done };
}

/** How a ping reads: good under 50 ms, fair under 100, poor above. */
export const pingLevel = (ping: number): "good" | "warn" | "bad" => (ping < 50 ? "good" : ping < 100 ? "warn" : "bad");

/** A row's ping as the list shows it. */
export const pingText = (ping: number | null | undefined): string =>
  typeof ping === "number" ? `${ping} ms` : ping === null ? "No answer" : "…";
