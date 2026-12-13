// Reads the engine's console output for the moments the loading screen shows. Pure, so it is unit tested.

export type EngineEvent =
  | { kind: "connected" }
  | { kind: "loading" }
  | { kind: "ingame" }
  | { kind: "disconnected"; reason: string }
  | { kind: "error"; message: string }
  /** The engine couldn't find a file the server precaches; `name` is relative to the game folders. */
  | { kind: "missing"; name: string }
  /** One pass of the engine's resource check; it repeats while anything is missing. */
  | { kind: "verifying" }
  /** The engine got a file from the server itself (one the manifest didn't list). */
  | { kind: "downloaded"; name: string };

/** Drops colour codes (^1) and the timestamp the engine puts in front of most lines ("[21:58:24] "). */
const strip = (line: string) =>
  line
    .replace(/\^\d/g, "")
    .replace(/^\[\d{1,2}:\d{2}:\d{2}\]\s*/, "")
    .trim();

export function classify(raw: string): EngineEvent | undefined {
  const line = strip(raw);
  if (/^(Host_Error|Fatal Error|Sys_Error)\b/i.test(line))
    return { kind: "error", message: line.replace(/^\w+:\s*/, "") };
  const sound = /^Error: Could not load sound (\S+)$/.exec(line);
  if (sound?.[1]) return { kind: "missing", name: sound[1].startsWith("sound/") ? sound[1] : `sound/${sound[1]}` };
  const model = /^Error: Could not load model (\S+) from disk$/.exec(line);
  if (model?.[1]) return { kind: "missing", name: model[1] };
  if (/^Verifying and downloading resources/i.test(line)) return { kind: "verifying" };
  const downloaded = /^processing downloaded\/(\S+)$/.exec(line);
  if (downloaded?.[1]) return { kind: "downloaded", name: downloaded[1] };
  if (/^Disconnected\b|^Server disconnected|^Dropped\b|connection refused|You have been (kicked|banned)/i.test(line)) {
    return { kind: "disconnected", reason: line };
  }
  // The moments of a join, in order, as Xash3D FWGS prints them.
  if (/^client connected at\b/i.test(line)) return { kind: "ingame" };
  if (/^BUILD \d+ SERVER\b/.test(line)) return { kind: "connected" };
  if (/^Setting up renderer|^SKY:/.test(line)) return { kind: "loading" };
  return undefined;
}
