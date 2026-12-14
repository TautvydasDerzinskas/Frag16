"use client";

// The play setup window (design/play-setup.html, option A): before joining, the player profile playing (its avatar,
// which edits it, its name and Switch; design/play-profiles.html, flow B), its spray and crosshair, its mouse
// sensitivity (design/picture-settings.html, option A), then a graphics preset and the settings under it. A profile that asks for its admin password at each Play asks here. Nothing
// downloads or connects until Play. PlayStart holds what's chosen.
import Link from "next/link";
import { type Dispatch, type SetStateAction, useId, useRef, useState } from "react";
import { BOB, type Hands, showBob } from "@/lib/game/setup/hands";
import { SENSITIVITY, showSensitivity, snap } from "@/lib/game/setup/picture";
import { passwordProblem, type PlayerProfile } from "@/lib/game/setup/profiles";
import { nameProblem, type PlaySetup } from "@/lib/game/setup/setup";
import { LogoIcon } from "../../Icons";
import type { GameServerInfo } from "../GameScreen";
import { Setting, Slider, Switch } from "./controls";
import { CrosshairPicker, CrosshairPreview, crosshairSummary } from "./CrosshairPicker";
import { GraphicsSettings } from "./GraphicsSettings";
import { reopen, useModal } from "./modal";
import css from "./PlaySetup.module.scss";
import { ProfileAvatar } from "./ProfileAvatar";
import pcss from "./Profiles.module.scss";
import { SprayPicker, spraySummary, SprayWall } from "./SprayPicker";

type Props = {
  server: GameServerInfo;
  /** The profile playing: its avatar, and whether it asks for its admin password. */
  profile: PlayerProfile;
  setup: PlaySetup;
  onSetup: Dispatch<SetStateAction<PlaySetup>>;
  /** The profile's own spray picture, a PNG data URL, if it chose one before. */
  picture: string | null;
  onPicture: (picture: string | null) => void;
  /** Another profile has the name. */
  nameTaken: boolean;
  contentBase: string;
  exitHref: string;
  onEdit: () => void;
  onSwitch: () => void;
  /** Play, with the admin password typed for a profile that asks for it. */
  onPlay: (password: string | undefined) => void;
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
  profile,
  setup,
  onSetup: setSetup,
  picture,
  onPicture: setPicture,
  nameTaken,
  contentBase,
  exitHref,
  onEdit,
  onSwitch,
  onPlay,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const play = useRef<HTMLButtonElement>(null);
  const played = useRef(false);
  const [open, setOpen] = useState<"spray" | "crosshair" | null>(null);
  // Typed for this join only, and never kept.
  const [password, setPassword] = useState("");
  const id = useId();
  // A modal dialog: the page behind it is inert until Play.
  useModal(dialog, play);

  const asks = profile.password.kind === "ask";
  const passwordWrong = asks && password !== "" ? passwordProblem(password) : undefined;
  const problem = nameProblem(setup.name) ?? passwordWrong;
  const nameHint =
    nameProblem(setup.name) ??
    (nameTaken ? "Another profile has this name: the server would rename one of you." : undefined);
  const toggle = (drawer: "spray" | "crosshair") => setOpen((o) => (o === drawer ? null : drawer));
  const setHands = <K extends keyof Hands>(key: K, value: Hands[K]) =>
    setSetup((s) => ({ ...s, hands: { ...s.hands, [key]: value } }));

  return (
    <dialog
      ref={dialog}
      className={css.setup}
      aria-labelledby={`${id}-title`}
      // Esc doesn't close it: Back and the close button leave, and only Play goes on.
      onCancel={(e) => e.preventDefault()}
      // Browsers close a modal dialog on a second Esc regardless; it comes straight back.
      onClose={() => reopen(dialog.current, played.current)}
    >
      <form
        className={`win raised ${css.window}`}
        onSubmit={(e) => {
          e.preventDefault();
          if (problem) return;
          played.current = true;
          dialog.current?.close();
          onPlay(asks && password !== "" ? password : undefined);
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
            <div className={pcss.head}>
              <button
                type="button"
                className={pcss.avatarButton}
                aria-label={`Edit ${profile.setup.name}'s profile`}
                title="Edit profile"
                onClick={onEdit}
              >
                <ProfileAvatar avatar={profile.avatar} name={setup.name} size={40} />
                <span className={pcss.pen} aria-hidden="true">
                  ✎
                </span>
              </button>
              <label className={css.name}>
                <input
                  value={setup.name}
                  onChange={(e) => setSetup((s) => ({ ...s, name: e.target.value }))}
                  maxLength={24}
                  aria-label="Name"
                  aria-invalid={nameProblem(setup.name) !== undefined}
                  aria-describedby={`${id}-name-hint`}
                  autoComplete="off"
                  spellCheck={false}
                />
                <small aria-hidden="true">{setup.name.length}/24</small>
              </label>
              <button type="button" className="btn" onClick={onSwitch} title="Play as another profile, or add one">
                Switch
              </button>
            </div>
            <p id={`${id}-name-hint`} className={nameHint ? `${css.hint} ${css.problem}` : css.hint}>
              {nameHint ?? "Everyone on the server sees this."}
            </p>
            {asks && (
              <div className={pcss.ask}>
                <span id={`${id}-password`}>Admin password</span>
                <label className={css.name}>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    maxLength={32}
                    aria-labelledby={`${id}-password`}
                    aria-invalid={passwordWrong !== undefined}
                    aria-describedby={`${id}-password-hint`}
                    placeholder="Type it to be admin"
                    autoComplete="off"
                    spellCheck={false}
                  />
                </label>
                <p id={`${id}-password-hint`} className={passwordWrong ? `${css.hint} ${css.problem}` : css.hint}>
                  {passwordWrong ?? "Asked at each Play and never kept. Leave it empty to play without admin."}
                </p>
              </div>
            )}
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
            <div className={css.settings}>
              <div className={css.group}>Controls</div>
              <Setting label="Mouse sensitivity" hint="How far the view turns for a move of the mouse">
                <Slider
                  label="Mouse sensitivity"
                  min={SENSITIVITY.min}
                  max={SENSITIVITY.max}
                  step={SENSITIVITY.step}
                  value={setup.sensitivity}
                  onChange={(v) => setSetup((s) => ({ ...s, sensitivity: snap(SENSITIVITY, v) }))}
                  show={showSensitivity}
                />
              </Setting>
              <div className={css.group}>Weapon</div>
              <Setting label="Show weapons in hands">
                <Switch label="Show weapons in hands" on={setup.hands.show} onChange={(v) => setHands("show", v)} />
              </Setting>
              <Setting label="Right hand mode" hint="Off holds the weapon in the left hand">
                <Switch label="Right hand mode" on={setup.hands.right} onChange={(v) => setHands("right", v)} />
              </Setting>
              <Setting label="Hand bob while running" hint="How much the weapon and the view sway as you run">
                <Slider
                  label="Hand bob while running"
                  min={BOB.min}
                  max={BOB.max}
                  step={BOB.step}
                  value={setup.hands.bob}
                  onChange={(v) => setHands("bob", snap(BOB, v))}
                  show={showBob}
                />
              </Setting>
            </div>
          </section>
          <section className={css.section} aria-labelledby={`${id}-graphics`}>
            <h2 className={css.heading} id={`${id}-graphics`}>
              Graphics <small>Pick a preset, or change anything below</small>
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
            <small className={css.keys}>
              <kbd>Shift</kbd>+<kbd>F</kbd> or <kbd>F8</kbd>
            </small>
          </label>
          <label className="chk">
            <input
              type="checkbox"
              checked={setup.roulette}
              onChange={(e) => setSetup((s) => ({ ...s, roulette: e.target.checked }))}
            />
            Luck roulette between rounds
          </label>
          <span className={css.spacer} />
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
