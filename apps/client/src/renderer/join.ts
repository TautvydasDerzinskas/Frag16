// A join, handed from the launcher (index.html) to the game page (game.html) in the window's session storage: which
// server, where its content is, who's playing and what the list said about the server. The engine starts once a page,
// so each join is a page of its own; a reload of that page joins again from the same ticket. A match that ends on its
// own leaves why for the launcher, as the play page does for its list (apps/play back.ts).
import { ListedMode } from "@frag16/protocol";
import { z } from "zod";
import type { ClientApi, Prepared, SyncProgress } from "../shared/api";

export const JOIN_KEY = "frag16.client.join";
export const LEFT_KEY = "frag16.client.left";
export const LINK_KEY = "frag16.client.link";

const Ticket = z.object({
  address: z.string().max(300),
  contentBase: z.string().regex(/^content\/[\w.-]+\/$/),
  profile: z.string().min(1).max(100),
  /** The profile's password, for a profile that asks for it each time. */
  password: z.string().max(200).optional(),
  /** frag16.com lists the server, so its web play opens it too (the Esc menu's invite link). */
  listed: z.boolean().optional(),
  server: z.object({
    name: z.string().max(200),
    map: z.string().max(100),
    players: z.number().int().min(0),
    slots: z.number().int().min(0),
    mode: ListedMode.optional(),
    region: z.string().max(100).nullable(),
  }),
});
export type JoinTicket = z.infer<typeof Ticket>;

type Session = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function writeTicket(storage: Session, ticket: JoinTicket): void {
  storage.setItem(JOIN_KEY, JSON.stringify(ticket));
}

/** The ticket the launcher left, or undefined for none, or one that isn't a ticket. */
export function readTicket(storage: Session | null): JoinTicket | undefined {
  try {
    const parsed = Ticket.safeParse(JSON.parse(storage?.getItem(JOIN_KEY) ?? "null"));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** Why the last match ended, on which server. */
export type LeftNote = { server: string; reason: string };

export function leaveNote(storage: Session | null, note: LeftNote): void {
  try {
    storage?.setItem(LEFT_KEY, JSON.stringify(note));
  } catch {
    // The launcher just doesn't say.
  }
}

/** The note the last match left, once: the launcher's toast says it, and it's gone. */
export function takeNote(storage: Session | null): LeftNote | undefined {
  try {
    const text = storage?.getItem(LEFT_KEY);
    storage?.removeItem(LEFT_KEY);
    const note = JSON.parse(text ?? "null") as Partial<LeftNote> | null;
    return typeof note?.server === "string" && typeof note.reason === "string"
      ? { server: note.server, reason: note.reason }
      : undefined;
  } catch {
    return undefined;
  }
}

const ADDRESS = /^[a-z0-9.-]{1,253}:\d{1,5}$/i;

/** A frag16:// link's server, which the game page took mid-match and hands back to the launcher to join. */
export function passLink(storage: Session | null, address: string): void {
  try {
    storage?.setItem(LINK_KEY, address);
  } catch {
    // The launcher opens on its list instead.
  }
}

/** The server a match handed back, once. */
export function takePassedLink(storage: Session | null): string | undefined {
  try {
    const address = storage?.getItem(LINK_KEY);
    storage?.removeItem(LINK_KEY);
    return address && ADDRESS.test(address) ? address : undefined;
  } catch {
    return undefined;
  }
}

export type JoinRequest = {
  /** The address as the list or a frag16:// link gave it. */
  address: string;
  profile: string;
  password?: string;
  /** What frag16.com's list says about the server, when it's listed: its name, mode and country. */
  listed?: { name: string; country: string | null; mode: ListedMode };
};

/**
 * Gets the server ready (its own files fetched, its content served: src/main/host.ts), then leaves the ticket for the
 * game page. Resolves with what the preparing found, for the launcher to say before it opens the game page.
 */
export async function prepareJoin(
  api: Pick<ClientApi, "game">,
  storage: Session,
  request: JoinRequest,
  onProgress?: (progress: SyncProgress) => void,
): Promise<Prepared> {
  const stop = onProgress ? api.game.onPrepare(onProgress) : () => {};
  try {
    const prepared = await api.game.prepare(request.address);
    const { probe } = prepared;
    writeTicket(storage, {
      address: prepared.address,
      contentBase: prepared.contentBase,
      profile: request.profile,
      password: request.password,
      listed: request.listed !== undefined,
      server: {
        name: probe?.name || request.listed?.name || prepared.address,
        map: probe?.map ?? "",
        players: probe?.players ?? 0,
        slots: probe?.slots ?? 0,
        mode: request.listed?.mode,
        region: request.listed?.country ?? null,
      },
    });
    return prepared;
  } finally {
    stop();
  }
}

/** frag16.com's web play, which opens any server frag16.com lists: `?server=<ip>:<port>`. */
export const WEB_PLAY = "https://frag16.com/play/";

/**
 * The link the Esc menu's Copy invite link copies: frag16.com's web play for a server frag16.com lists, which anyone
 * can open in a browser; otherwise a frag16:// link, which opens the server in this app.
 */
export function inviteLink(ticket: Pick<JoinTicket, "address" | "listed">): string {
  return ticket.listed ? `${WEB_PLAY}?server=${ticket.address}` : `frag16://${ticket.address}`;
}
