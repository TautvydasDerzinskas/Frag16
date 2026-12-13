"use client";

// Waiting out a full server (design/join-full-server.html, option A): the Couldn't join window with Keep trying, which
// turns the same window into the wait, with the slots, the time waited, the tries and Stop waiting.
import Link from "next/link";
import { type CSSProperties, useEffect, useId, useState } from "react";
import type { Refusal } from "@/lib/game/session";
import { type SlotCount, WAIT_POLICY, type WaitStatus } from "@/lib/game/slotWait";
import { refusalNote, waitClock } from "@/lib/game/waitView";
import { LogoIcon } from "../Icons";
import type { GameExit, GameServerInfo } from "./GameScreen";
import css from "./FullServer.module.scss";

type Props = {
  server: GameServerInfo;
  why: Refusal;
  /** The last look at the player count; null before one, or where the page can't look. */
  count: SlotCount | null;
  /** The wait under way (null before its first status), or undefined when not waiting. */
  wait: WaitStatus | null | undefined;
  /** How long the wait went on, after Stop waiting. */
  waited?: number;
  exit: GameExit;
  onKeepTrying: () => void;
  onStop: () => void;
};

/** The most cells the slots row draws; Counter-Strike servers take 32 players at most. */
const MAX_CELLS = 32;

/** The current time, once a second while `on`. */
function useClock(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [on]);
  return now;
}

/** A cell per slot, the taken ones lit: amber while none is free. */
function Slots({ count }: { count: SlotCount }) {
  const full = count.players >= count.slots;
  const cells = Math.min(count.slots, MAX_CELLS);
  const taken = Math.min(count.players, cells);
  return (
    <div className={full ? `${css.slots} ${css.full}` : css.slots}>
      <div className={css.count}>
        <b>
          Players {count.players}/{count.slots}
        </b>
        <span className={css.state}>{full ? "No free slot" : "A slot is free"}</span>
      </div>
      <div className={css.cells} style={{ "--slots": cells } as CSSProperties} aria-hidden="true">
        {Array.from({ length: cells }, (_, i) => (
          <i key={i} className={i < taken ? css.taken : undefined} />
        ))}
      </div>
    </div>
  );
}

export function FullServerWindow({ server, why, count, wait, waited, exit, onKeepTrying, onStop }: Props) {
  const title = useId();
  const waiting = wait !== undefined;
  const now = useClock(waiting);

  // Esc stops the wait, as the button says.
  useEffect(() => {
    if (!waiting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      onStop();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [waiting, onStop]);

  const heading = waiting
    ? `Waiting for a slot on ${server.name}`
    : why === "full"
      ? `${server.name} is full`
      : `Couldn't join ${server.name}`;
  const next = wait && !wait.trying && !count ? Math.max(0, Math.ceil((wait.nextTryAt - now) / 1000)) : 0;

  return (
    <section className={`win raised ${css.window}`} role="dialog" aria-labelledby={title}>
      <div className="win-title">
        <LogoIcon />
        <span id={title}>{heading}</span>
      </div>
      <div className="win-body">
        {!waiting && (
          <p className={`note ${css.note}`}>
            {refusalNote(why, count?.slots ?? null)}
            {waited !== undefined && ` You waited ${waitClock(waited)}.`}
          </p>
        )}
        {count && <Slots count={count} />}
        {waiting && (
          <p className={css.stats}>
            <span>
              <b>{waitClock(wait ? now - wait.since : 0)}</b> waited
            </span>
            <span>
              try <b>{wait?.attempts ?? 1}</b>
            </span>
            {wait?.trying ? (
              <span className={css.trying}>Trying to join…</span>
            ) : count ? (
              <span>Looking every {WAIT_POLICY.lookMs / 1000} s</span>
            ) : (
              <span>Next try in {next} s</span>
            )}
          </p>
        )}
        {/* Read out when the wait starts and as each try begins, not with every tick of the clock. */}
        <p className="sr-only" role="status">
          {waiting ? (wait?.trying ? "Trying to join." : "Waiting for a free slot.") : ""}
        </p>
        <div className="form">
          <div className="row">
            <Link className="btn" href={exit.href}>
              {exit.label}
            </Link>
            {waiting ? (
              <button
                key="stop"
                type="button"
                className="btn primary"
                onClick={onStop}
                aria-keyshortcuts="Escape"
                autoFocus
              >
                Stop waiting <kbd className={css.key}>Esc</kbd>
              </button>
            ) : (
              <button key="keep" type="button" className="btn primary" onClick={onKeepTrying} autoFocus>
                Keep trying
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
