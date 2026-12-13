"use client";

// The game screen (design C): the game fills the window; a loading view covers it until we're in the match.
// Esc opens a small pause bar instead of the engine's own menu.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { adminKey } from "@/lib/game/adminKey";
import { type Engine, stopEngine } from "@/lib/game/engine/boot";
import { attachMatch, type MatchLink } from "@/lib/game/match/attach";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { describe, type JoinSetup, joinServer, type JoinStatus } from "@/lib/game/session";
import { joinSetupFor, sprayPng } from "@/lib/game/setup/join";
import type { PlaySetup } from "@/lib/game/setup/setup";
import { openTransport, type BridgeTarget } from "@/lib/game/transport/open";
import { LogoIcon } from "../Icons";
import { FullscreenButton, toggleFullscreen } from "./FullscreenButton";
import { LoadingView, MapBackdrop } from "./LoadingView";
import { GameOverlay } from "./overlay/GameOverlay";
import { PlaySetupWindow } from "./setup/PlaySetupWindow";
import css from "./GameScreen.module.scss";

/** `id` is the server's stable ID from the server list: the browser's admin secret is kept per server by it. */
export type GameServerInfo = {
  id: string;
  name: string;
  map: string;
  players: number;
  slots: number;
  region: string | null;
  amxx: boolean;
};

/** Where leaving goes, and the end screen's name for it. */
export type GameExit = { href: string; label: string };

/**
 * The play setup window, shown before joining (the play page): the setup kept from last time, the player's own spray
 * picture, and where to keep what they choose. Nothing loads or connects until its Play. Without it the screen joins
 * straight away as `name`.
 */
export type GameSetup = {
  initial: PlaySetup;
  picture: string | null;
  save: (setup: PlaySetup, picture: string | null) => void;
};

type Props = {
  server: GameServerInfo;
  name: string;
  guest: boolean;
  loginHref: string;
  contentBase: string;
  bridge: BridgeTarget;
  exit: GameExit;
  setup?: GameSetup;
};

type Phase =
  | { kind: "loading" }
  | { kind: "playing" }
  | { kind: "failed"; message: string }
  | { kind: "ended"; message: string };

const initial: JoinStatus = {
  stage: "engine",
  progress: { engine: 0, files: 0, map: 0, connect: 0 },
  downloaded: 0,
  toDownload: 0,
  detail: "Starting",
};

// The engine can start only once per page load, and React runs effects twice in development.
let started = false;

/** The page's storage, or null where the browser refuses it (some private windows throw on access). */
function pageStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** The pause bar's way into the admin command bar, for admins (Frag16 Server's admin plugin). */
function AdminMenuButton({ store, onOpen }: { store: MatchStore; onOpen: () => void }) {
  const admin = useMatch(store, (s) => s.admin !== null && s.admin.role !== "none");
  if (!admin) return null;
  return (
    <button type="button" className="btn" onClick={onOpen} aria-keyshortcuts="F2" title="F2">
      Admin menu
    </button>
  );
}

export function GameScreen({ server, name, guest, loginHref, contentBase, bridge, exit, setup }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | undefined>(undefined);
  const [match, setMatch] = useState<MatchLink | undefined>(undefined);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [status, setStatus] = useState(initial);
  const [paused, setPaused] = useState(false);
  // Each press of the pause bar's Admin menu button, for the overlay to open its admin bar.
  const [adminAsk, setAdminAsk] = useState(0);
  const pending = useRef<JoinStatus | undefined>(undefined);
  const frame = useRef(0);
  // Who joins and how: known at once without the setup window, and on its Play with it. The join starts then.
  const [ready, setReady] = useState<Promise<JoinSetup> | undefined>(() =>
    setup ? undefined : Promise.resolve({ name }),
  );
  const [player, setPlayer] = useState(setup?.initial.name ?? name);
  // The FPS counter, from the setup window's box; Shift+F or F8 in the game turns it on and off, and that is kept.
  const [fps, setFps] = useState(setup?.initial.fps ?? false);
  const chosen = useRef<{ setup: PlaySetup; picture: string | null } | undefined>(undefined);

  // Progress arrives per network chunk; the screen redraws at most once per frame.
  const onStatus = useCallback((next: JoinStatus) => {
    pending.current = next;
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      if (pending.current) setStatus(pending.current);
    });
  }, []);

  useEffect(() => {
    if (started || !canvas.current || !ready) return;
    started = true;
    const abort = new AbortController();
    const link = openTransport(bridge);
    joinServer({
      canvas: canvas.current,
      contentBase,
      map: server.map,
      transport: link,
      setup: ready,
      adminKey: adminKey(pageStorage(), server.id),
      signal: abort.signal,
      onStatus,
      onEnd: (message) => setPhase({ kind: "ended", message }),
      onLine: process.env.NODE_ENV === "development" ? (line) => console.debug("[engine]", line) : undefined,
      onStarted: (booted) => {
        const linked = attachMatch(booted);
        if (process.env.NODE_ENV === "development") {
          console.debug("[match] hooked", linked.hooked.join(" "));
          (window as unknown as { __frag16Match?: MatchLink }).__frag16Match = linked;
        }
        setMatch(linked);
      },
    }).then(
      (e) => {
        engine.current = e;
        setPhase({ kind: "playing" });
        canvas.current?.focus();
      },
      (error: unknown) => {
        abort.abort();
        link.close();
        setPhase({ kind: "failed", message: describe(error) });
      },
    );
  }, [bridge, contentBase, onStatus, ready, server.id, server.map]);

  const onPlay = (picked: PlaySetup, picture: string | null) => {
    setup?.save(picked, picture);
    chosen.current = { setup: picked, picture };
    setPlayer(picked.name);
    setFps(picked.fps);
    setReady(
      joinSetupFor(picked, {
        canvas: canvas.current!,
        devicePixelRatio: () => window.devicePixelRatio,
        sprayPng: () => sprayPng(contentBase, picked, picture),
      }).catch(() => ({ name: picked.name })),
    );
  };

  // Esc pauses (the browser releases the mouse on its own); the engine never sees it. With our in-game screens on,
  // their key handler does this, since Esc first closes a screen of ours.
  useEffect(() => {
    if (match) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || phase.kind !== "playing") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setPaused((p) => !p);
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [match, phase.kind]);

  const resume = () => {
    setPaused(false);
    canvas.current?.focus();
    void canvas.current?.requestPointerLock?.();
  };
  const leave = () => {
    stopEngine(engine.current);
    window.location.assign("/");
  };
  const focusGame = useCallback(() => canvas.current?.focus(), []);
  // The admin bar closed: the game gets the keyboard back, and the mouse where the browser allows it (a key or a click
  // closed the bar; after Esc, the next click on the game takes it).
  const backToGame = useCallback(() => {
    canvas.current?.focus();
    void canvas.current?.requestPointerLock?.();
  }, []);
  const onFps = (on: boolean) => {
    setFps(on);
    const kept = chosen.current;
    if (!setup || !kept) return;
    kept.setup = { ...kept.setup, fps: on };
    setup.save(kept.setup, kept.picture);
  };
  const openAdmin = () => {
    setPaused(false);
    setAdminAsk((n) => n + 1);
  };

  return (
    <div className={css.game} data-phase={phase.kind}>
      <canvas
        ref={canvas}
        id="canvas"
        tabIndex={0}
        aria-label={`Counter-Strike on ${server.name}`}
        onContextMenu={(e) => e.preventDefault()}
      />
      {phase.kind === "playing" && match && (
        <GameOverlay
          link={match}
          serverName={server.name}
          map={server.map}
          paused={paused}
          onPause={() => setPaused((p) => !p)}
          adminAsk={adminAsk}
          onResume={backToGame}
          fps={fps}
          onFps={onFps}
        />
      )}
      {phase.kind === "loading" && !ready && <MapBackdrop map={server.map} />}
      {phase.kind === "loading" && ready && (
        <LoadingView
          server={server}
          status={status}
          name={player}
          guest={guest}
          loginHref={loginHref}
          exitHref={exit.href}
        />
      )}
      {phase.kind === "loading" && !ready && setup && (
        <PlaySetupWindow
          server={server}
          initial={setup.initial}
          picture={setup.picture}
          contentBase={contentBase}
          exitHref={exit.href}
          onPlay={onPlay}
        />
      )}
      {phase.kind === "playing" && paused && (
        <div className={css.pause} role="dialog" aria-label="Paused">
          <span className="logo">
            <LogoIcon />
            <span>
              FRAG<b>16</b>
            </span>
          </span>
          <span className={css.where}>
            <b>{server.name}</b> <span className="mono">{server.map}</span>
          </span>
          <button type="button" className="btn primary" onClick={resume} autoFocus>
            Resume
          </button>
          {match && <AdminMenuButton store={match.store} onOpen={openAdmin} />}
          <button
            type="button"
            className="btn"
            onClick={() => void toggleFullscreen()}
            aria-keyshortcuts="Alt+Enter"
            title="Alt+Enter"
          >
            Full screen
          </button>
          <button type="button" className="btn" onClick={leave}>
            Leave server
          </button>
        </div>
      )}
      {(phase.kind === "loading" || phase.kind === "playing") && <FullscreenButton onEnter={focusGame} />}
      {(phase.kind === "failed" || phase.kind === "ended") && (
        <div className={css.end}>
          <section className="win raised" aria-label={phase.kind === "failed" ? "Couldn't join" : "Left the server"}>
            <div className="win-title">
              <LogoIcon />
              {phase.kind === "failed" ? `Couldn't join ${server.name}` : `Left ${server.name}`}
            </div>
            <div className="win-body">
              <p className={phase.kind === "failed" ? "note err" : "note"}>{phase.message}</p>
              <div className="form">
                <div className="row">
                  <Link className="btn" href={exit.href}>
                    {exit.label}
                  </Link>
                  <button type="button" className="btn primary" onClick={() => window.location.reload()}>
                    Try again
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
