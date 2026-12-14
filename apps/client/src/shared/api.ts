// What the preload (src/preload/preload.ts) gives the window as `window.frag16`, and the IPC channels behind it. The
// window asks; the main process (src/main/main.ts) answers from the computer: game files, frag16.com's list, UDP to
// game servers. Nothing here lets the page reach any other file, address or program.
import type { ListedServer } from "@frag16/protocol";
import type { Probe, ProbedPlayer } from "../main/a2s";
import type { GameFilesStatus } from "../main/game-files";
import type { SyncProgress } from "../main/server-files";
import type { ClientUpdates } from "./updates";

export type { ClientUpdates, GameFilesStatus, ListedServer, Probe, ProbedPlayer, SyncProgress };

/** frag16.com's list as the client last fetched it. */
export type ServerListView = {
  servers: ListedServer[];
  /** When frag16.com made the list, or 0 before any fetch worked. */
  generatedAt: number;
  /** Why the last fetch failed, while the list shown is an older one (or none). */
  error?: string;
  /** When Refresh may fetch again, in this computer's milliseconds. */
  refreshAt: number;
};

/** What a join needs before the game opens: the server's own files here, and where the game reads its content. */
export type Prepared = {
  /** The server's address as ip:port, the address the game's link opens. */
  address: string;
  /** Where the game page reads the server's content (the content protocol), relative to the page. */
  contentBase: string;
  /** The server answered A2S_INFO: what it said, or null when it didn't answer. */
  probe: Probe | null;
  /**
   * The server's own files: here (`synced`), not listed by the server (not a Frag16 Server, or an older one), or not
   * fetched, with why. Either way the game joins, and its own downloads fill what's missing, slowly.
   */
  files: { kind: "synced" | "unlisted" } | { kind: "failed"; message: string };
};

/** Calls `callback` for each event, until the function returned is called. */
type Subscribe<T extends unknown[]> = (callback: (...args: T) => void) => () => void;

export type ClientApi = {
  platform: string;
  version: string;
  gameFiles: {
    status(): Promise<GameFilesStatus>;
    /** Installs what's missing, or waits for the install already running. */
    install(): Promise<GameFilesStatus>;
    stop(): Promise<void>;
    /** Asks for a folder that holds valve/ and cstrike/; a folder without them is refused with a reason. */
    choose(): Promise<GameFilesStatus>;
    onChange: Subscribe<[GameFilesStatus]>;
  };
  servers: {
    list(refresh?: boolean): Promise<ServerListView>;
    /** A2S_INFO to `address` (host:port): its ping and what it says now, or null when it doesn't answer. */
    probe(address: string): Promise<Probe | null>;
    players(address: string): Promise<ProbedPlayer[] | null>;
  };
  links: {
    /** The address of the last frag16:// link opened and not yet taken; null when there's none. */
    take(): Promise<string | null>;
    /** A frag16:// link was opened while the app runs: take() gives its address. */
    onLink: Subscribe<[]>;
  };
  game: {
    /** Gets the server at `address` ready: its own files fetched, and its content set up for the game page. */
    prepare(address: string): Promise<Prepared>;
    onPrepare: Subscribe<[SyncProgress]>;
    /** Opens a UDP link to `address` (ip:port, as prepare gave it). Resolves with its id once it can send. */
    open(address: string): Promise<number>;
    send(id: number, datagram: Uint8Array): void;
    close(id: number): void;
    onDatagram: Subscribe<[number, Uint8Array]>;
    /** A link that failed after it opened, with why. */
    onClosed: Subscribe<[number, string]>;
  };
  app: {
    /** Quits Frag16, from the game's Esc menu. */
    quit(): void;
  };
  /** Whether a newer release changes the game, as the main process last heard from GitHub (main/updates.ts). */
  updates: {
    view(): Promise<ClientUpdates>;
    /** Asks GitHub now, unless it was asked in the last minute. */
    check(): Promise<ClientUpdates>;
    onChange: Subscribe<[ClientUpdates]>;
  };
};

/** The channels the window invokes, each answered once. */
export const INVOKE = {
  gameFilesStatus: "game-files:status",
  gameFilesInstall: "game-files:install",
  gameFilesStop: "game-files:stop",
  gameFilesChoose: "game-files:choose",
  serversList: "servers:list",
  serversProbe: "servers:probe",
  serversPlayers: "servers:players",
  linksTake: "links:take",
  gamePrepare: "game:prepare",
  gameOpen: "game:open",
  updatesView: "updates:view",
  updatesCheck: "updates:check",
} as const;

/** The channels the window sends on, unanswered. */
export const SEND = { gameSend: "game:send", gameClose: "game:close", appQuit: "app:quit" } as const;

/** The channels the main process sends to the window. */
export const EVENTS = {
  gameFiles: "game-files:changed",
  link: "links:opened",
  prepare: "game:prepare-progress",
  datagram: "game:datagram",
  closed: "game:closed",
  updates: "updates:changed",
} as const;

/** An invoke's answer: the result, or the error's message, so the window sees why without Electron's wrapping. */
export type Answer<T> = { result: T } | { error: string };
