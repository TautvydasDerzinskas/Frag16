"use client";

// The play setup window (design/play-setup.html, option A): before joining, the player's name, spray and crosshair,
// then a graphics profile and the settings under it. The game files download behind it while the player chooses.
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import type { JoinStatus } from "@/lib/game/session";
import { downloadLine, nameProblem, type PlaySetup } from "@/lib/game/setup/setup";
import { LogoIcon } from "../../Icons";
import type { GameServerInfo } from "../GameScreen";
import { CrosshairPicker, CrosshairPreview, crosshairSummary } from "./CrosshairPicker";
import { GraphicsSettings } from "./GraphicsSettings";
import css from "./PlaySetup.module.scss";
import { SprayPicker, spraySummary, SprayWall } from "./SprayPicker";

type Props = {
  server: GameServerInfo;
  initial: PlaySetup;
  /** The player's own spray picture, a PNG data URL, if they chose one before. */
  picture: string | null;
  contentBase: string;
  status: JoinStatus;
  exitHref: string;
  onPlay: (setup: PlaySetup, picture: string | null) => void;
};

function Chevron() {
  return (
    <svg className={css.chev} width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path d="M1 3l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

export function PlaySetupWindow({
  server,
  initial,
  picture: initialPicture,
  contentBase,
  status,
  exitHref,
  onPlay,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const play = useRef<HTMLButtonElement>(null);
  const played = useRef(false);
  const [setup, setSetup] = useState(initial);
  const [picture, setPicture] = useState(initialPicture);
  const [open, setOpen] = useState<"spray" | "crosshair" | null>(null);
  const id = useId();

  // A modal dialog: the loading screen behind it is inert until Play.
  useEffect(() => {
    const d = dialog.current;
    if (!d || d.open) return;
    d.showModal();
    play.current?.focus();
  }, []);

  const problem = nameProblem(setup.name);
  const toggle = (drawer: "spray" | "crosshair") => setOpen((o) => (o === drawer ? null : drawer));

  return (
    <dialog
      ref={dialog}
      className={css.setup}
      aria-labelledby={`${id}-title`}
      // Esc doesn't close it: Back and the close button leave, and only Play goes on.
      onCancel={(e) => e.preventDefault()}
      // Browsers close a modal dialog on a second Esc regardless; it comes straight back.
      onClose={() => {
        if (!played.current) dialog.current?.showModal();
      }}
    >
      <form
        className={`win raised ${css.window}`}
        onSubmit={(e) => {
          e.preventDefault();
          if (problem) return;
          played.current = true;
          dialog.current?.close();
          // The picture is kept even while a logo is chosen, for choosing it again next time.
          onPlay({ ...setup, name: setup.name.trim() }, picture);
        }}
      >
        <div className="win-title">
          <LogoIcon />
          <span id={`${id}-title`}>Before you play</span>
          <span className={css.where}>
            {server.name} · {server.map}
          </span>
          <Link className={css.close} href={exitHref} aria-label="Back" title="Back">
            <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <path d="M1 1l8 8M9 1 1 9" />
            </svg>
          </Link>
        </div>
        <div className={css.body}>
          <section className={css.section} aria-labelledby={`${id}-you`}>
            <h2 className={css.heading} id={`${id}-you`}>
              You
            </h2>
            <label className={css.name}>
              <input
                value={setup.name}
                onChange={(e) => setSetup((s) => ({ ...s, name: e.target.value }))}
                maxLength={24}
                aria-label="Name"
                aria-invalid={problem !== undefined}
                aria-describedby={`${id}-name-hint`}
                autoComplete="off"
                spellCheck={false}
              />
              <small aria-hidden="true">{setup.name.length}/24</small>
            </label>
            <p id={`${id}-name-hint`} className={problem ? `${css.hint} ${css.problem}` : css.hint}>
              {problem ?? "Everyone on the server sees this."}
            </p>
            <div className={css.chips}>
              <button
                type="button"
                className={css.chip}
                aria-expanded={open === "spray"}
                aria-controls="setup-spray"
                onClick={() => toggle("spray")}
              >
                <SprayWall base={contentBase} spray={setup.spray} picture={picture} />
                <span>
                  <b>Spray</b>
                  <small>{spraySummary(setup.spray)}</small>
                </span>
                <Chevron />
              </button>
              <button
                type="button"
                className={css.chip}
                aria-expanded={open === "crosshair"}
                aria-controls="setup-crosshair"
                onClick={() => toggle("crosshair")}
              >
                <CrosshairPreview crosshair={setup.crosshair} />
                <span>
                  <b>Crosshair</b>
                  <small>{crosshairSummary(setup.crosshair)}</small>
                </span>
                <Chevron />
              </button>
            </div>
            {open === "spray" && (
              <SprayPicker
                base={contentBase}
                spray={setup.spray}
                picture={picture}
                onChange={(spray, next) => {
                  setSetup((s) => ({ ...s, spray }));
                  setPicture(next);
                }}
              />
            )}
            {open === "crosshair" && (
              <CrosshairPicker
                crosshair={setup.crosshair}
                onChange={(crosshair) => setSetup((s) => ({ ...s, crosshair }))}
              />
            )}
          </section>
          <section className={css.section} aria-labelledby={`${id}-graphics`}>
            <h2 className={css.heading} id={`${id}-graphics`}>
              Graphics <small>Pick a profile, or change anything below</small>
            </h2>
            <GraphicsSettings setup={setup} onChange={setSetup} />
          </section>
        </div>
        <div className={css.footer}>
          <label className="chk">
            <input
              type="checkbox"
              checked={setup.fps}
              onChange={(e) => setSetup((s) => ({ ...s, fps: e.target.checked }))}
            />
            FPS counter in game
          </label>
          <span className={css.spacer} />
          <span className={css.progress}>{downloadLine(status)}</span>
          <Link className="btn" href={exitHref}>
            Back
          </Link>
          <button ref={play} type="submit" className={`btn primary lg ${css.play}`} disabled={problem !== undefined}>
            Play <kbd>Enter</kbd>
          </button>
        </div>
      </form>
    </dialog>
  );
}
