"use client";

// The profile editor (design/play-profiles.html; password field P2): over the picker or the setup window, for a new
// profile or one kept already. The avatar, the name and the admin password; the spray, crosshair and graphics stay
// in the setup window, where they're seen. Delete asks first, in place of the buttons.
import { type CSSProperties, useId, useRef, useState } from "react";
import { checkDraft, type ProfileDraft } from "@/lib/game/setup/profileDraft";
import { AVATAR_COLOURS, initials, type PlayerProfile } from "@/lib/game/setup/profiles";
import { FRAG16_SPRAYS } from "@/lib/game/setup/sprays";
import { LogoIcon } from "../../Icons";
import { radioKeys } from "./controls";
import { useModal } from "./modal";
import css from "./PlaySetup.module.scss";
import { ArtCanvas, ProfileAvatar } from "./ProfileAvatar";
import pcss from "./Profiles.module.scss";

type Props = {
  /** The profile edited, or undefined for a new one. */
  editing: PlayerProfile | undefined;
  initial: ProfileDraft;
  avatarOnly?: boolean;
  profiles: readonly PlayerProfile[];
  /** For a new profile: whose spray, crosshair and graphics it can copy. */
  copyFrom: PlayerProfile | undefined;
  /** The page is plain http://, so a password crosses the network unencrypted (profileDraft sentInClear). */
  inClear: boolean;
  onCancel: () => void;
  /** Keeps the profile; a message when it couldn't. */
  onSave: (draft: ProfileDraft) => string | undefined;
  onDelete: () => void;
};

const AVATAR_KEYS = ["initials", ...FRAG16_SPRAYS.map((a) => a.id)];

export function ProfileEditor({
  editing,
  avatarOnly,
  initial,
  profiles,
  copyFrom,
  inClear,
  onCancel,
  onSave,
  onDelete,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const avatarButton = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState(initial);
  const [show, setShow] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [failed, setFailed] = useState<string | undefined>(undefined);
  const id = useId();
  useModal(dialog, avatarOnly ? avatarButton : nameField);

  const check = checkDraft(draft, profiles, editing?.id);
  // A new profile's empty name isn't wrong yet, only not ready: Add profile stays off without a red hint.
  const nameWrong = (check.name !== undefined || check.taken) && !(draft.name === "" && !editing);
  const change = (next: Partial<ProfileDraft>) => setDraft((d) => ({ ...d, ...next }));
  const avatarKey = draft.avatar.kind === "art" ? draft.avatar.art : "initials";
  const chooseAvatar = (key: string) =>
    change({
      avatar:
        key === "initials"
          ? { kind: "initials", colour: draft.avatar.colour }
          : { kind: "art", art: key, colour: draft.avatar.colour },
    });
  const chooseColour = (colour: (typeof AVATAR_COLOURS)[number]["id"]) =>
    change({ avatar: { ...draft.avatar, colour } });
  const only = profiles.length <= 1;
  const title = avatarOnly ? "Edit avatar" : editing ? `Edit ${editing.setup.name}` : "New profile";
  const shownName = draft.name.trim() || "this name";

  return (
    <dialog
      ref={dialog}
      className={css.setup}
      aria-labelledby={`${id}-title`}
      // Esc cancels, as the close button does.
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <form
        className={`win raised ${css.window}`}
        onSubmit={(e) => {
          e.preventDefault();
          if (!avatarOnly && !check.ok) return;
          setFailed(onSave(draft));
        }}
      >
        <div className="win-title">
          <LogoIcon />
          <span id={`${id}-title`}>{title}</span>
          <button type="button" className={css.close} aria-label="Cancel" title="Cancel" onClick={onCancel}>
            <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <path d="M1 1l8 8M9 1 1 9" />
            </svg>
          </button>
        </div>
        <div className={css.body}>
          <section className={css.section} aria-labelledby={`${id}-avatar`}>
            <h2 className={css.heading} id={`${id}-avatar`}>
              Avatar <small>Only this browser shows it</small>
            </h2>
            <div className={pcss.avatarRow}>
              <ProfileAvatar avatar={draft.avatar} name={draft.name} size={72} />
              <div className={pcss.avatarChoices}>
                <div
                  className={pcss.avatars}
                  role="radiogroup"
                  tabIndex={-1}
                  aria-label="Avatar"
                  onKeyDown={radioKeys(AVATAR_KEYS, avatarKey, chooseAvatar)}
                >
                  {AVATAR_KEYS.map((key) => {
                    const art = FRAG16_SPRAYS.find((a) => a.id === key);
                    return (
                      <button
                        key={key}
                        ref={avatarKey === key ? avatarButton : undefined}
                        type="button"
                        role="radio"
                        className={pcss.avatarChoice}
                        aria-checked={avatarKey === key}
                        tabIndex={avatarKey === key ? 0 : -1}
                        aria-label={art?.name ?? "Initials"}
                        title={art?.name ?? "Initials"}
                        onClick={() => chooseAvatar(key)}
                      >
                        {art ? <ArtCanvas art={art.id} /> : draft.name.trim() ? initials(draft.name) : "Aa"}
                      </button>
                    );
                  })}
                </div>
                <div
                  className={css.swatches}
                  role="radiogroup"
                  tabIndex={-1}
                  aria-label="Avatar colour"
                  onKeyDown={radioKeys(
                    AVATAR_COLOURS.map((c) => c.id),
                    draft.avatar.colour,
                    chooseColour,
                  )}
                >
                  {AVATAR_COLOURS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      role="radio"
                      className={css.swatch}
                      style={{ "--swatch": c.hex } as CSSProperties}
                      aria-checked={draft.avatar.colour === c.id}
                      tabIndex={draft.avatar.colour === c.id ? 0 : -1}
                      aria-label={c.name}
                      title={c.name}
                      onClick={() => chooseColour(c.id)}
                    />
                  ))}
                </div>
              </div>
            </div>
          </section>
          {!avatarOnly && (
            <>
              <section className={css.section} aria-labelledby={`${id}-name`}>
                <h2 className={css.heading} id={`${id}-name`}>
                  Name
                </h2>
                <label className={css.name}>
                  <input
                    ref={nameField}
                    value={draft.name}
                    onChange={(e) => change({ name: e.target.value })}
                    maxLength={24}
                    aria-label="Name"
                    aria-invalid={nameWrong}
                    aria-describedby={`${id}-name-hint`}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <small aria-hidden="true">{draft.name.length}/24</small>
                </label>
                <p id={`${id}-name-hint`} className={nameWrong ? `${css.hint} ${css.problem}` : css.hint}>
                  {nameWrong
                    ? (check.name ?? "Another profile has this name: the server would rename one of you.")
                    : "Everyone on the server sees this."}
                </p>
              </section>
              {!editing && copyFrom && (
                <section className={css.section} aria-labelledby={`${id}-start`}>
                  <h2 className={css.heading} id={`${id}-start`}>
                    Settings <small>Spray, crosshair and graphics; change them in the window after</small>
                  </h2>
                  <div
                    className={css.pick}
                    role="radiogroup"
                    tabIndex={-1}
                    aria-labelledby={`${id}-start`}
                    onKeyDown={radioKeys([false, true], draft.copy, (copy) => change({ copy }))}
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={!draft.copy}
                      tabIndex={draft.copy ? -1 : 0}
                      onClick={() => change({ copy: false })}
                    >
                      Start from the defaults
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={draft.copy}
                      tabIndex={draft.copy ? 0 : -1}
                      onClick={() => change({ copy: true })}
                    >
                      Copy {copyFrom.setup.name}&apos;s
                    </button>
                  </div>
                </section>
              )}
              <section className={css.section} aria-labelledby={`${id}-password`}>
                <h2 className={css.heading} id={`${id}-password`}>
                  Admin password <small>Optional</small>
                </h2>
                {draft.ask ? (
                  <p className={css.hint}>Typed in the window at each Play, and never kept in this browser.</p>
                ) : (
                  <>
                    <label className={css.name}>
                      <input
                        type={show ? "text" : "password"}
                        value={draft.password}
                        onChange={(e) => change({ password: e.target.value })}
                        maxLength={32}
                        aria-label="Admin password"
                        aria-invalid={check.password !== undefined}
                        placeholder="None"
                        autoComplete="new-password"
                        spellCheck={false}
                      />
                      <button type="button" className={pcss.reveal} onClick={() => setShow((s) => !s)}>
                        {show ? "Hide" : "Show"}
                      </button>
                    </label>
                    {check.password && <p className={`${css.hint} ${css.problem}`}>{check.password}</p>}
                  </>
                )}
                <label className="chk">
                  <input type="checkbox" checked={draft.ask} onChange={(e) => change({ ask: e.target.checked })} />
                  Ask each time I play instead of keeping it
                </label>
                <p className={css.hint}>
                  Only for servers where the host added <b>{shownName}</b> as an admin by name and password (Frag16
                  Server › Settings › Admins). Sent when you join; other players never see it.
                  {!draft.ask && " Kept in this browser: anyone using it could read it."}
                </p>
                {inClear && (
                  <p className={pcss.warn}>This page is http://, so the password crosses your network unencrypted.</p>
                )}
              </section>
            </>
          )}
        </div>
        <div className={css.footer}>
          {confirm ? (
            <div className={pcss.confirm} role="alert">
              <span>
                Delete <b>{editing?.setup.name}</b>? Their setup, spray and admin secret go from this browser.
              </span>
              <span className={css.spacer} />
              <button type="button" className="btn" onClick={() => setConfirm(false)} autoFocus>
                Keep
              </button>
              <button type="button" className={`btn ${pcss.danger}`} onClick={onDelete}>
                Delete
              </button>
            </div>
          ) : (
            <>
              {editing && !avatarOnly && (
                <button
                  type="button"
                  className={`btn ${pcss.danger}`}
                  disabled={only}
                  title={only ? "The only profile can't be deleted" : undefined}
                  onClick={() => setConfirm(true)}
                >
                  Delete
                </button>
              )}
              {failed && (
                <p className={pcss.warn} role="alert">
                  {failed}
                </p>
              )}
              <span className={css.spacer} />
              <button type="button" className="btn" onClick={onCancel}>
                Cancel
              </button>
              <button type="submit" className="btn primary lg" disabled={!avatarOnly && !check.ok}>
                {editing ? "Save" : "Add profile"}
              </button>
            </>
          )}
        </div>
      </form>
    </dialog>
  );
}
