"use client";

// Who's playing? (design/play-profiles.html, flow B): before the setup window, in a tab that hasn't chosen yet while
// this browser has several player profiles. A tile per profile picks it; its pencil edits it; Add profile makes one.
import Link from "next/link";
import { useId, useRef } from "react";
import { MAX_PROFILES, type PlayerProfile } from "@/lib/game/setup/profiles";
import { LogoIcon } from "../../Icons";
import type { GameServerInfo } from "../GameScreen";
import { reopen, useModal } from "./modal";
import css from "./PlaySetup.module.scss";
import { ProfileAvatar } from "./ProfileAvatar";
import pcss from "./Profiles.module.scss";

type Props = {
  server: GameServerInfo;
  profiles: readonly PlayerProfile[];
  /** The profile played last, focused first and marked. */
  last: string | undefined;
  exitHref: string;
  onPick: (id: string) => void;
  onEdit: (id: string) => void;
  onAdd: () => void;
};

export function ProfilePicker({ server, profiles, last, exitHref, onPick, onEdit, onAdd }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const id = useId();
  useModal(dialog, first);

  return (
    <dialog
      ref={dialog}
      className={`${css.setup} ${pcss.who}`}
      aria-labelledby={`${id}-title`}
      onCancel={(e) => e.preventDefault()}
      onClose={() => reopen(dialog.current, false)}
    >
      <div className={`win raised ${css.window}`}>
        <div className="win-title">
          <LogoIcon />
          <span id={`${id}-title`}>Who&apos;s playing?</span>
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
          <section className={css.section} aria-labelledby={`${id}-title`}>
            <ul className={pcss.tiles}>
              {profiles.map((p) => {
                const name = p.setup.name;
                return (
                  <li key={p.id} className={pcss.tile}>
                    <button
                      ref={p.id === (last ?? profiles[0]?.id) ? first : undefined}
                      type="button"
                      className={pcss.pick}
                      onClick={() => onPick(p.id)}
                    >
                      <ProfileAvatar avatar={p.avatar} name={name} size={64} />
                      <b>{name}</b>
                      <small>
                        {p.password.kind !== "none" ? (
                          <span className={pcss.tag}>Admin</span>
                        ) : p.id === last ? (
                          "Played last"
                        ) : null}
                      </small>
                    </button>
                    <button
                      type="button"
                      className={pcss.edit}
                      aria-label={`Edit ${name}'s profile`}
                      title="Edit profile"
                      onClick={() => onEdit(p.id)}
                    >
                      ✎
                    </button>
                  </li>
                );
              })}
              {profiles.length < MAX_PROFILES && (
                <li className={pcss.tile}>
                  <button type="button" className={`${pcss.pick} ${pcss.add}`} onClick={onAdd}>
                    <span className={pcss.plus} aria-hidden="true">
                      +
                    </span>
                    <b>Add profile</b>
                    <small />
                  </button>
                </li>
              )}
            </ul>
            <p className={css.hint}>
              Each tab plays as its own profile: two people can play from this browser at once.
            </p>
          </section>
        </div>
      </div>
    </dialog>
  );
}
