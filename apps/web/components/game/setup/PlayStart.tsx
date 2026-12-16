"use client";

// Who's playing, then the setup (design/play-profiles.html, flow B), over the play page before anything loads. The
// player profiles come from the book the page gives (lib/game/setup/profileBook). With several profiles, a tab that
// hasn't chosen asks who's playing first; then comes the setup window for that profile, with Switch to go back and
// its avatar to edit it. The profile editor opens over either. Play keeps what was chosen in the profile, and joins
// with the profile's name, admin secret and password.
import type { LogoSource } from "@/lib/game/setup/join";
import { type SetStateAction, useEffect, useRef, useState } from "react";
import type { JoinAdmin } from "@/lib/game/session";
import type { ProfileBook } from "@/lib/game/setup/profileBook";
import { draftPassword, editDraft, newDraft, type ProfileDraft, sentInClear } from "@/lib/game/setup/profileDraft";
import { joinPassword, nameTaken } from "@/lib/game/setup/profiles";
import { tabProfile } from "@/lib/game/setup/profileStore";
import { nameProblem, type PlaySetup } from "@/lib/game/setup/setup";
import type { GameServerInfo } from "../GameScreen";
import { PlaySetupWindow } from "./PlaySetupWindow";
import { ProfileEditor } from "./ProfileEditor";
import { ProfilePicker } from "./ProfilePicker";

type Props = {
  server: GameServerInfo;
  book: ProfileBook;
  contentBase: LogoSource;
  exitHref: string;
  /** Joins with the setup, as the profile, with its admin secret and password. */
  onPlay: (setup: PlaySetup, picture: string | null, admin: JoinAdmin, profile: string) => void;
};

/** The profile in the setup window, with what the window has changed so far. */
type Playing = { id: string; setup: PlaySetup; picture: string | null };
/** The editor, for a profile (or a new one, without an ID), and what it opened with. */
type Editing = { id: string | undefined; draft: ProfileDraft };

const STORAGE_FULL = "Couldn't keep it: this browser's storage is full.";

function opened(book: ProfileBook, id: string): Playing | undefined {
  const open = book.open(id);
  return open && { id, setup: open.setup, picture: open.picture };
}

export function PlayStart({ server, book, contentBase, exitHref, onPlay }: Props) {
  const [profiles, setProfiles] = useState(() => book.list());
  const [playing, setPlaying] = useState<Playing | undefined>(() => {
    const { profile, chosen } = book.tab();
    return profile && (chosen || book.list().length === 1) ? opened(book, profile.id) : undefined;
  });
  const [editing, setEditing] = useState<Editing | undefined>(undefined);
  // What had focus when the editor opened, for when it closes.
  const opener = useRef<HTMLElement | null>(null);

  // Another tab added, changed or deleted a profile. If it deleted the one playing here, this tab chooses again.
  useEffect(
    () =>
      book.watch(() => {
        const list = book.list();
        setProfiles(list);
        setPlaying((p) =>
          p && list.some((q) => q.id === p.id) ? p : list.length === 1 ? opened(book, list[0]!.id) : undefined,
        );
      }),
    [book],
  );

  const refresh = () => setProfiles(book.list());
  const profile = playing && profiles.find((p) => p.id === playing.id);

  const pick = (id: string) => {
    book.choose(id);
    setPlaying(opened(book, id));
  };
  /** Keeps what the window changed, with the name only if it can be used. */
  const keep = (p: Playing) => {
    const kept = profiles.find((q) => q.id === p.id)?.setup.name ?? p.setup.name;
    const name = nameProblem(p.setup.name) === undefined ? p.setup.name.trim() : kept;
    book.save(p.id, { setup: { ...p.setup, name } }, p.picture);
  };
  const switchProfile = () => {
    if (playing) keep(playing);
    refresh();
    setPlaying(undefined);
  };
  const play = (password: string | undefined) => {
    if (!playing || !profile) return;
    const setup = { ...playing.setup, name: playing.setup.name.trim() };
    // The picture is kept even while a logo is chosen, for choosing it again next time.
    book.save(playing.id, { setup, used: Date.now() }, playing.picture);
    book.choose(playing.id);
    onPlay(
      setup,
      playing.picture,
      { key: book.adminKey(playing.id), password: joinPassword(profile, password) },
      playing.id,
    );
  };

  const openEditor = (id: string | undefined) => {
    const edited = id === undefined ? undefined : profiles.find((p) => p.id === id);
    if (id !== undefined && !edited) return;
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setEditing({ id, draft: edited ? editDraft(edited) : newDraft(profiles) });
  };
  const closeEditor = () => {
    setEditing(undefined);
    const back = opener.current;
    requestAnimationFrame(() => {
      if (back?.isConnected) back.focus();
    });
  };
  // A new profile can copy the profile playing (as the window has it), or else the one this tab would start as.
  const copyFrom = profile ?? tabProfile(null, profiles);
  const saveEditor = (draft: ProfileDraft): string | undefined => {
    if (!editing) return undefined;
    const name = draft.name.trim();
    const password = draftPassword(draft);
    if (editing.id === undefined) {
      const source =
        draft.copy && copyFrom ? (playing?.id === copyFrom.id ? playing : opened(book, copyFrom.id)) : undefined;
      const made = book.add({
        name,
        avatar: draft.avatar,
        password,
        setup: source?.setup,
        picture: source?.setup.spray.kind === "picture" ? source.picture : null,
      });
      if (!made) return STORAGE_FULL;
      // The profile that was playing keeps what its window changed.
      if (playing) keep(playing);
      book.choose(made.id);
      refresh();
      setEditing(undefined);
      setPlaying(opened(book, made.id));
      return undefined;
    }
    const id = editing.id;
    const here = playing?.id === id ? playing : undefined;
    const kept = profiles.find((p) => p.id === id);
    if (!kept) return STORAGE_FULL;
    const setup = { ...(here?.setup ?? kept.setup), name };
    if (!book.save(id, { avatar: draft.avatar, password, setup }, here?.picture)) return STORAGE_FULL;
    if (here) setPlaying({ ...here, setup });
    refresh();
    closeEditor();
    return undefined;
  };
  const deleteEdited = () => {
    const id = editing?.id;
    if (id === undefined) return;
    book.remove(id);
    const list = book.list();
    setProfiles(list);
    setEditing(undefined);
    if (playing?.id !== id) return;
    // The profile playing is gone: the one left plays, or this tab chooses again.
    if (list.length === 1) pick(list[0]!.id);
    else setPlaying(undefined);
  };

  const setSetup = (next: SetStateAction<PlaySetup>) =>
    setPlaying((p) => p && { ...p, setup: typeof next === "function" ? next(p.setup) : next });
  const setPicture = (picture: string | null) => setPlaying((p) => p && { ...p, picture });
  const edited = editing?.id === undefined ? undefined : profiles.find((p) => p.id === editing.id);
  const inClear = typeof window !== "undefined" && sentInClear(window.location.href);

  return (
    <>
      {playing && profile ? (
        <PlaySetupWindow
          key={profile.id}
          server={server}
          profile={profile}
          setup={playing.setup}
          onSetup={setSetup}
          picture={playing.picture}
          onPicture={setPicture}
          nameTaken={nameTaken(profiles, playing.setup.name, profile.id)}
          contentBase={contentBase}
          exitHref={exitHref}
          onEdit={() => openEditor(profile.id)}
          onSwitch={switchProfile}
          onPlay={play}
        />
      ) : (
        <ProfilePicker
          server={server}
          profiles={profiles}
          last={tabProfile(null, profiles)?.id}
          exitHref={exitHref}
          onPick={pick}
          onEdit={openEditor}
          onAdd={() => openEditor(undefined)}
        />
      )}
      {editing && (editing.id === undefined || edited) && (
        <ProfileEditor
          editing={edited}
          initial={editing.draft}
          profiles={profiles}
          copyFrom={copyFrom}
          inClear={inClear}
          onCancel={closeEditor}
          onSave={saveEditor}
          onDelete={deleteEdited}
        />
      )}
    </>
  );
}
