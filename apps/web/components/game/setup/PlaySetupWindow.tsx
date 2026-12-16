"use client";

// Option A in design/before-you-play.html. PlayStart owns the join draft so changing sections never
// resets a choice. The desktop launcher reuses these panels with Done/Cancel and its own profile editor.
import Link from "next/link";
import { type Dispatch, type SetStateAction, useId, useRef, useState } from "react";
import type { LogoSource } from "@/lib/game/setup/join";
import type { PlayerProfile } from "@/lib/game/setup/profiles";
import { nameProblem, type PlaySetup } from "@/lib/game/setup/setup";
import { LogoIcon } from "../../Icons";
import type { GameServerInfo } from "../GameScreen";
import { backdropOf } from "../mapArt";
import { ControlSettings } from "./ControlSettings";
import { CrosshairPicker, crosshairSummary } from "./CrosshairPicker";
import { EffectsSettings, GraphicsSettings, PresetLink } from "./GraphicsSettings";
import { reopen, useModal } from "./modal";
import shared from "./PlaySetup.module.scss";
import { type Section, SetupMenu } from "./SetupMenu";
import { type AdminField, SetupProfile } from "./SetupProfile";
import css from "./SetupWindow.module.scss";
import { SprayPicker, spraySummary } from "./SprayPicker";

type Props = {
  server?: GameServerInfo;
  pictures?: string;
  profile: PlayerProfile;
  setup: PlaySetup;
  onSetup: Dispatch<SetStateAction<PlaySetup>>;
  picture: string | null;
  onPicture: (picture: string | null) => void;
  nameTaken: boolean;
  contentBase: LogoSource;
  exitHref?: string;
  admin?: AdminField;
  failure?: string;
  onEdit: () => void;
  onSwitch?: () => void;
  onPlay: () => void;
  onCancel?: () => void;
};

function CloseMark() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M1 1l8 8M9 1 1 9" />
    </svg>
  );
}

export function PlaySetupWindow({
  server,
  pictures,
  profile,
  setup,
  onSetup: setSetup,
  picture,
  onPicture,
  nameTaken,
  contentBase,
  exitHref = "/",
  admin,
  failure,
  onEdit,
  onSwitch,
  onPlay,
  onCancel,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const play = useRef<HTMLButtonElement>(null);
  const pane = useRef<HTMLElement>(null);
  const [section, setSection] = useState<Section>("Profile");
  const id = useId();
  useModal(dialog, play);

  const problem = nameProblem(setup.name) ? "Check name" : admin?.problem ? "Check admin password" : undefined;
  const map = server && backdropOf(server.map, pictures);
  // A shortcut leaves the panel that contained the focused button. Move focus into the new one.
  const open = (next: Section) => {
    setSection(next);
    requestAnimationFrame(() => {
      const current = pane.current;
      if (!current) return;
      const invalid = current.querySelector<HTMLElement>('input[aria-invalid="true"]');
      (invalid ?? current).focus();
    });
  };

  return (
    <dialog
      ref={dialog}
      className={`${shared.setup} ${css.dialog}`}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onCancel?.();
      }}
      onClose={() => reopen(dialog.current, false)}
    >
      <form
        className={`win raised ${css.window}`}
        onSubmit={(event) => {
          event.preventDefault();
          if (!problem) onPlay();
        }}
      >
        <div className="win-title">
          <LogoIcon />
          <span id={id}>{onCancel ? "Profile settings" : "Before you play"}</span>
          {onCancel ? (
            <button type="button" className={shared.close} onClick={onCancel} aria-label="Cancel" title="Cancel">
              <CloseMark />
            </button>
          ) : (
            <Link className={shared.close} href={exitHref} aria-label="Back" title="Back">
              <CloseMark />
            </Link>
          )}
        </div>
        <div className={css.middle}>
          <SetupMenu
            profile={profile}
            name={setup.name}
            section={section}
            onSection={setSection}
            onEdit={onEdit}
            onSwitch={onSwitch}
          />
          <section className={css.pane} key={section} ref={pane} tabIndex={-1} aria-labelledby={id + "-section"}>
            <header>
              <h2 id={id + "-section"}>{section === "Profile" ? "Player profile" : section}</h2>
              {section === "Profile" && (
                <button type="button" className="btn" onClick={onEdit}>
                  <span aria-hidden="true">✎</span>
                  {onCancel ? "Edit profile" : "Edit avatar"}
                </button>
              )}
              {section === "Spray" && <small>{spraySummary(setup.spray)}</small>}
              {section === "Crosshair" && <small>{crosshairSummary(setup.crosshair)}</small>}
              {section === "Display" && <small>Graphics preset</small>}
              {section === "Effects" && <PresetLink profile={setup.profile} onDisplay={() => open("Display")} />}
            </header>
            {section === "Profile" && (
              <SetupProfile
                setup={setup}
                setSetup={setSetup}
                admin={admin}
                nameTaken={nameTaken}
                contentBase={contentBase}
                picture={picture}
                onSection={open}
              />
            )}
            {section === "Spray" && (
              <SprayPicker
                base={contentBase}
                spray={setup.spray}
                picture={picture}
                onChange={(spray, next) => {
                  setSetup((s) => ({ ...s, spray }));
                  onPicture(next);
                }}
              />
            )}
            {section === "Crosshair" && (
              <CrosshairPicker
                crosshair={setup.crosshair}
                onChange={(crosshair) => setSetup((s) => ({ ...s, crosshair }))}
              />
            )}
            {section === "Controls" && <ControlSettings setup={setup} setSetup={setSetup} />}
            {section === "Display" && <GraphicsSettings setup={setup} onChange={setSetup} />}
            {section === "Effects" && <EffectsSettings setup={setup} onChange={setSetup} />}
          </section>
        </div>
        <div className={css.footer}>
          {problem ? (
            <button type="button" className={css.issue} onClick={() => open("Profile")}>
              {problem}
            </button>
          ) : failure ? (
            <span className={css.problem} role="alert">
              {failure}
            </span>
          ) : (
            server && (
              <div className={css.server}>
                {map && (
                  <img
                    alt=""
                    src={map.src}
                    onError={(e) => {
                      e.currentTarget.hidden = true;
                    }}
                  />
                )}
                <span>
                  <b>{server.map}</b>
                  {server.name}
                </span>
              </div>
            )
          )}
          <span className={shared.spacer} />
          {onCancel ? (
            <button type="button" className="btn" onClick={onCancel}>
              Cancel
            </button>
          ) : (
            <Link className="btn" href={exitHref}>
              Back
            </Link>
          )}
          <button ref={play} type="submit" className={`btn primary ${css.play}`} disabled={!!problem}>
            {onCancel ? (
              "Done"
            ) : (
              <>
                <span aria-hidden="true">▶</span> Play
              </>
            )}{" "}
            <kbd>Enter</kbd>
          </button>
        </div>
      </form>
    </dialog>
  );
}
