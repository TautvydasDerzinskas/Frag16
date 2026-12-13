"use client";

// The game screen (design C): the game fills the window; a loading view covers it until we're in the match.
// Esc opens a small pause bar instead of the engine's own menu.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { type Engine, stopEngine } from "@/lib/game/engine/boot";
import { attachMatch, type MatchLink } from "@/lib/game/match/attach";
import { describe, joinServer, type JoinStatus } from "@/lib/game/session";
import { openTransport, type BridgeTarget } from "@/lib/game/transport/open";
import { LogoIcon } from "../Icons";
import { FullscreenButton, toggleFullscreen } from "./FullscreenButton";
import { LoadingView } from "./LoadingView";
import { GameOverlay } from "./overlay/GameOverlay";
import css from "./GameScreen.module.scss";

export type GameServerInfo = { name: string; map: string; players: number; slots: number; region: string | null; amxx: boolean };

type Props = {
  server: GameServerInfo;
  name: string;
  guest: boolean;
  loginHref: string;
  contentBase: string;
  bridge: BridgeTarget;
};

type Phase = { kind: "loading" } | { kind: "playing" } | { kind: "failed"; message: string } | { kind: "ended"; message: string };

const initial: JoinStatus = { stage: "engine", progress: { engine: 0, files: 0, map: 0, connect: 0 }, downloaded: 0, toDownload: 0, detail: "Starting" };

// The engine can start only once per page load, and React runs effects twice in development.
let started = false;

export function GameScreen({ server, name, guest, loginHref, contentBase, bridge }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | undefined>(undefined);
  const [match, setMatch] = useState<MatchLink | undefined>(undefined);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [status, setStatus] = useState(initial);
  const [paused, setPaused] = useState(false);
  const pending = useRef<JoinStatus | undefined>(undefined);
  const frame = useRef(0);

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
    if (started || !canvas.current) return;
    started = true;
    const abort = new AbortController();
    const link = openTransport(bridge);
    joinServer({
      canvas: canvas.current, contentBase, map: server.map, transport: link, name, signal: abort.signal, onStatus,
      onEnd: (message) => setPhase({ kind: "ended", message }),
      onLine: process.env.NODE_ENV === "development" ? (line) => console.debug("[engine]", line) : undefined,
      onStarted: (booted) => {
        const linked = attachMatch(booted);
        if (process.env.NODE_ENV === "development") {
          console.debug("[match] hooked", linked.hooked.join(" "));
          (window as unknown as { __outpostMatch?: MatchLink }).__outpostMatch = linked;
        }
        setMatch(linked);
      },
    }).then((e) => {
      engine.current = e;
      setPhase({ kind: "playing" });
      canvas.current?.focus();
    }, (error: unknown) => {
      abort.abort();
      link.close();
      setPhase({ kind: "failed", message: describe(error) });
    });
  }, [bridge, contentBase, name, onStatus, server.map]);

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

  return (
    <div className={css.game} data-phase={phase.kind}>
      <canvas ref={canvas} id="canvas" tabIndex={0} aria-label={`Counter-Strike on ${server.name}`} onContextMenu={(e) => e.preventDefault()} />
      {phase.kind === "playing" && match && (
        <GameOverlay link={match} serverName={server.name} map={server.map} paused={paused} onPause={() => setPaused((p) => !p)} />
      )}
      {phase.kind === "loading" && <LoadingView server={server} status={status} name={name} guest={guest} loginHref={loginHref} />}
      {phase.kind === "playing" && paused && (
        <div className={css.pause} role="dialog" aria-label="Paused">
          <span className="logo"><LogoIcon />Outpost</span>
          <span className={css.where}><b>{server.name}</b> <span className="mono">{server.map}</span></span>
          <button type="button" className="btn primary" onClick={resume} autoFocus>Resume</button>
          <button type="button" className="btn" onClick={() => void toggleFullscreen()} aria-keyshortcuts="Alt+Enter" title="Alt+Enter">Full screen</button>
          <button type="button" className="btn" onClick={leave}>Leave server</button>
        </div>
      )}
      {(phase.kind === "loading" || phase.kind === "playing") && <FullscreenButton onEnter={focusGame} />}
      {(phase.kind === "failed" || phase.kind === "ended") && (
        <div className={css.end}>
          <section className="win raised" aria-label={phase.kind === "failed" ? "Couldn't join" : "Left the server"}>
            <div className="win-title"><LogoIcon />{phase.kind === "failed" ? `Couldn't join ${server.name}` : `Left ${server.name}`}</div>
            <div className="win-body">
              <p className={phase.kind === "failed" ? "note err" : "note"}>{phase.message}</p>
              <div className="form"><div className="row">
                <Link className="btn" href="/">Back to servers</Link>
                <button type="button" className="btn primary" onClick={() => window.location.reload()}>Try again</button>
              </div></div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
