// Who's playing? (design/game-client.html, option B): the profiles as glass tiles over a dimmed map. Pick yourself and
// press Next; the pencil opens the profile's settings (the play page's setup window, with Done), and its avatar there
// the profile editor. Opened from a frag16:// link, it names that server and Next is Join.
import { useEffect, useState } from "react";
import { ProfileAvatar } from "@/components/game/setup/ProfileAvatar";
import { PlaySetupWindow } from "@/components/game/setup/PlaySetupWindow";
import { ProfileEditor } from "@/components/game/setup/ProfileEditor";
import type { ProfileBook } from "@/lib/game/setup/profileBook";
import { draftPassword, editDraft, newDraft, type ProfileDraft } from "@/lib/game/setup/profileDraft";
import { MAX_PROFILES, nameTaken, type PlayerProfile } from "@/lib/game/setup/profiles";
import { nameProblem, type PlaySetup } from "@/lib/game/setup/setup";
import { Backdrop } from "./Backdrop";
import css from "./Launcher.module.scss";

/** The content the spray picker reads Half-Life's logos from (src/main/host.ts LOCAL_CONTENT). */
const LOCAL_CONTENT = "content/local/";
const STORAGE_FULL = "Couldn't keep it: the storage is full.";

/** A server a frag16:// link opened, and what it said about itself. */
export type LinkTarget = { address: string; name?: string; map?: string };

type Props = {
  book: ProfileBook;
  profiles: readonly PlayerProfile[];
  /** Reads the profiles again after a change. */
  onChanged: () => void;
  picked: string | undefined;
  onPick: (id: string) => void;
  /** Next, or Join for a link, as the profile `id`. */
  onNext: (id: string) => void;
  link: LinkTarget | null;
  onDropLink: () => void;
  /** A window is open over the screen: the screen's keys wait. */
  onBusy: (busy: boolean) => void;
  /** The launcher has a window of its own open (joining): the keys wait. */
  blocked: boolean;
};

/** A profile's settings window, with what it changed so far. */
type Settings = { id: string; setup: PlaySetup; picture: string | null };
type Editing = { id: string | undefined; draft: ProfileDraft };

export function WhoScreen({
  book,
  profiles,
  onChanged,
  picked,
  onPick,
  onNext,
  link,
  onDropLink,
  onBusy,
  blocked,
}: Props) {
  const [settings, setSettings] = useState<Settings | undefined>(undefined);
  const [editing, setEditing] = useState<Editing | undefined>(undefined);
  const busy = settings !== undefined || editing !== undefined;
  useEffect(() => onBusy(busy), [busy, onBusy]);
  // The first run has no profile yet: the editor asks for one, once.
  const empty = profiles.length === 0;
  const [askedFirst, setAskedFirst] = useState(false);
  useEffect(() => {
    if (!empty || askedFirst) return;
    setAskedFirst(true);
    setEditing({ id: undefined, draft: newDraft([]) });
  }, [empty, askedFirst]);

  // Arrows move between the profiles, Enter goes on as the one picked (or the tile it's pressed on), Esc drops a link.
  useEffect(() => {
    if (busy || blocked) return;
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      const ids = profiles.map((p) => p.id);
      if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && ids.length > 0) {
        e.preventDefault();
        const at = ids.indexOf(picked ?? "");
        const id = ids[Math.min(ids.length - 1, Math.max(0, at < 0 ? 0 : at + (e.key === "ArrowRight" ? 1 : -1)))]!;
        onPick(id);
        document.getElementById(tileId(id))?.focus();
      } else if (e.key === "Enter") {
        const target = e.target instanceof HTMLElement ? e.target : null;
        const tile = target?.closest<HTMLElement>("[data-profile]")?.dataset.profile;
        if (target instanceof HTMLButtonElement && !tile) return;
        const id = tile ?? picked;
        if (!id) return;
        e.preventDefault();
        onNext(id);
      } else if (e.key === "Escape" && link) onDropLink();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, blocked, profiles, picked, onPick, onNext, link, onDropLink]);

  const openSettings = (id: string) => {
    const open = book.open(id);
    if (open) setSettings({ id, setup: open.setup, picture: open.picture });
  };
  const saveSettings = () => {
    if (!settings) return;
    const kept = profiles.find((p) => p.id === settings.id)?.setup.name ?? settings.setup.name;
    const name = nameProblem(settings.setup.name) === undefined ? settings.setup.name.trim() : kept;
    book.save(settings.id, { setup: { ...settings.setup, name } }, settings.picture);
    setSettings(undefined);
    onChanged();
  };

  const openEditor = (id: string | undefined) => {
    const edited = id === undefined ? undefined : profiles.find((p) => p.id === id);
    setEditing({ id, draft: edited ? editDraft(edited) : newDraft(profiles) });
  };
  const copyFrom = profiles.find((p) => p.id === picked);
  const saveEditor = (draft: ProfileDraft): string | undefined => {
    if (!editing) return undefined;
    const name = draft.name.trim();
    const password = draftPassword(draft);
    if (editing.id === undefined) {
      const source = draft.copy && copyFrom ? book.open(copyFrom.id) : undefined;
      const made = book.add({
        name,
        avatar: draft.avatar,
        password,
        setup: source?.setup,
        picture: source?.setup.spray.kind === "picture" ? source.picture : null,
      });
      if (!made) return STORAGE_FULL;
      setEditing(undefined);
      onChanged();
      onPick(made.id);
      return undefined;
    }
    const id = editing.id;
    const kept = profiles.find((p) => p.id === id);
    if (!kept) return STORAGE_FULL;
    // The settings window open for this profile keeps what it changed, with the new name.
    const here = settings?.id === id ? settings : undefined;
    const setup = { ...(here?.setup ?? kept.setup), name };
    if (!book.save(id, { avatar: draft.avatar, password, setup }, here?.picture)) return STORAGE_FULL;
    if (here) setSettings({ ...here, setup });
    setEditing(undefined);
    onChanged();
    return undefined;
  };
  const deleteEdited = () => {
    const id = editing?.id;
    if (id === undefined) return;
    book.remove(id);
    setEditing(undefined);
    if (settings?.id === id) setSettings(undefined);
    onChanged();
  };

  const inSettings = settings && profiles.find((p) => p.id === settings.id);
  const edited = editing?.id === undefined ? undefined : profiles.find((p) => p.id === editing.id);
  const linkName = link && (link.name || link.address);

  return (
    <>
      <Backdrop map={link?.map || "de_inferno"} dim />
      <div className={css.center}>
        <h1 className={css.title}>Who&apos;s playing?</h1>
        <p className={css.sub}>
          {link
            ? `Joining ${linkName}${link.map ? ` · ${link.map}` : ""}`
            : "Pick yourself, then Next. The pencil edits a profile and all its settings."}
        </p>
        <ul className={css.tiles}>
          {profiles.map((p) => (
            <li key={p.id}>
              <button
                id={tileId(p.id)}
                type="button"
                className={`${css.glass} ${css.tile}`}
                data-profile={p.id}
                aria-pressed={p.id === picked}
                onClick={() => onPick(p.id)}
                onDoubleClick={() => onNext(p.id)}
              >
                <ProfileAvatar avatar={p.avatar} name={p.setup.name} size={84} />
                <b>{p.setup.name}</b>
                <small>{p.password.kind !== "none" ? <span className={css.tag}>Admin</span> : " "}</small>
              </button>
              <button
                type="button"
                className={css.pen}
                aria-label={`${p.setup.name}'s settings`}
                title="Settings"
                onClick={() => openSettings(p.id)}
              >
                ✎
              </button>
            </li>
          ))}
          {profiles.length < MAX_PROFILES && (
            <li>
              <button type="button" className={`${css.glass} ${css.tile}`} onClick={() => openEditor(undefined)}>
                <span className={css.plus} aria-hidden="true">
                  +
                </span>
                <b>Add profile</b>
                <small>{" "}</small>
              </button>
            </li>
          )}
        </ul>
        <div className={css.next}>
          <button type="button" className="btn primary lg" disabled={!picked} onClick={() => picked && onNext(picked)}>
            {link ? "Join ▸" : "Next ▸"}
          </button>
          {link ? (
            <button type="button" className={css.quiet} onClick={onDropLink}>
              Not now
            </button>
          ) : (
            <span className={css.muted}>Enter</span>
          )}
        </div>
      </div>
      {settings && inSettings && (
        <PlaySetupWindow
          key={settings.id}
          profile={inSettings}
          setup={settings.setup}
          onSetup={(next) =>
            setSettings((s) => s && { ...s, setup: typeof next === "function" ? next(s.setup) : next })
          }
          picture={settings.picture}
          onPicture={(picture) => setSettings((s) => s && { ...s, picture })}
          nameTaken={nameTaken(profiles, settings.setup.name, settings.id)}
          contentBase={LOCAL_CONTENT}
          onEdit={() => openEditor(settings.id)}
          onPlay={saveSettings}
          onCancel={() => setSettings(undefined)}
        />
      )}
      {editing && (editing.id === undefined || edited) && (
        <ProfileEditor
          editing={edited}
          initial={editing.draft}
          profiles={profiles}
          copyFrom={copyFrom}
          inClear={false}
          onCancel={() => setEditing(undefined)}
          onSave={saveEditor}
          onDelete={deleteEdited}
        />
      )}
    </>
  );
}

const tileId = (id: string) => `profile-${id}`;
