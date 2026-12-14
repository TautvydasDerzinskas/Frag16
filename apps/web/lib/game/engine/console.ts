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
  | { kind: "downloaded"; name: string }
  /** The server turned the join down, for `reason` (its own words). See `Rejection` for `why`. */
  | { kind: "rejected"; why: Rejection; reason: string }
  /**
   * A map change: the server tells the engine to reconnect, and the engine drops the connection (sending the server
   * its disconnect, as when it leaves) and joins the next map at once. See engine/leaving.
   */
  | { kind: "reconnecting" };

/**
 * Why a server turned a join down. `full`: no free slot. `busy`: too many players still joining from one address
 * (Xash3D FWGS's sv_connect_max_per_ip, 3 by default), which every play page player shares, since the bridge sends
 * from 127.0.0.1. Both pass with time, so a join can wait them out; `other` reasons (a password, a ban) won't.
 */
export type Rejection = "full" | "busy" | "other";

/** Drops colour codes (^1) and the timestamp the engine puts in front of most lines ("[21:58:24] "). */
const strip = (line: string) =>
  line
    .replace(/\^\d/g, "")
    .replace(/^\[\d{1,2}:\d{2}:\d{2}\]\s*/, "")
    .trim();

/**
 * A server's answer turning the join down. Xash3D FWGS sends its reason twice, as an error message and as a remote
 * print ("Remote message from …:" on the line before), so the engine can log this line twice for one refusal:
 * "^1Server was reject the connection:^7 server is full". GoldSrc servers send only "Server is full.". The engine then
 * drops the connection without a line of its own, so this line is the only sign of it.
 */
function rejection(line: string): EngineEvent | undefined {
  const reason =
    /^Server (?:was )?reject(?:ed)? the connection:\s*(.*)$/i.exec(line)?.[1] ??
    (/^Server is full\.?$/i.test(line) ? line : undefined);
  if (reason === undefined) return undefined;
  const why: Rejection = /^server is full\b/i.test(reason)
    ? "full"
    : /^too many connections from your address\b/i.test(reason)
      ? "busy"
      : "other";
  return { kind: "rejected", why, reason: reason.trim() };
}

/** What to tell the player when a server turns the join down. */
export function describeRejection(why: Rejection, reason: string): string {
  if (why === "full") return "The server is full.";
  if (why === "busy") return "Too many players are joining the server at once.";
  const said = reason.replace(/[.\s]+$/, "");
  return said ? `The server turned the join down: ${said}.` : "The server turned the join down.";
}

/**
 * What to tell the player the server kicked them for. Xash3D FWGS prints the kick's message to the player as
 * `You were kicked from the game with message: "…"`, or `You were kicked from the game` without one. Frag16 Server's
 * plugins kick with whole sentences ("Kicked by Rookie."), shown as they are; ReGameDLL's idle kick says only
 * "Player idle".
 */
function kickReason(message: string | undefined): string {
  const said = message?.trim() ?? "";
  if (!said) return "The server kicked you.";
  if (/^player idle$/i.test(said)) return "The server kicked you for being idle.";
  return /[.!?]$/.test(said) ? said : `${said}.`;
}

export function classify(raw: string): EngineEvent | undefined {
  const line = strip(raw);
  if (/^(Host_Error|Fatal Error|Sys_Error)\b/i.test(line))
    return { kind: "error", message: line.replace(/^\w+:\s*/, "") };
  const rejected = rejection(line);
  if (rejected) return rejected;
  const sound = /^Error: Could not load sound (\S+)$/.exec(line);
  if (sound?.[1]) return { kind: "missing", name: sound[1].startsWith("sound/") ? sound[1] : `sound/${sound[1]}` };
  const model = /^Error: Could not load model (\S+) from disk$/.exec(line);
  if (model?.[1]) return { kind: "missing", name: model[1] };
  if (/^Verifying and downloading resources/i.test(line)) return { kind: "verifying" };
  const downloaded = /^processing downloaded\/(\S+)$/.exec(line);
  if (downloaded?.[1]) return { kind: "downloaded", name: downloaded[1] };
  // The server went quiet for cl_timeout seconds: the engine drops the connection and opens its console over the game.
  if (/^Server connection timed out\b/i.test(line))
    return { kind: "disconnected", reason: "The server stopped answering." };
  const kicked = /^You were kicked from the game(?: with message: "(.*)")?\s*$/i.exec(line);
  if (kicked) return { kind: "disconnected", reason: kickReason(kicked[1]) };
  if (/^reconnecting\.\.\.$/i.test(line)) return { kind: "reconnecting" };
  if (/^Disconnected\b|^Server disconnected|^Dropped\b|connection refused|You have been (kicked|banned)/i.test(line)) {
    return { kind: "disconnected", reason: line };
  }
  // The moments of a join, in order, as Xash3D FWGS prints them.
  if (/^client connected at\b/i.test(line)) return { kind: "ingame" };
  if (/^BUILD \d+ SERVER\b/.test(line)) return { kind: "connected" };
  if (/^Setting up renderer|^SKY:/.test(line)) return { kind: "loading" };
  return undefined;
}
