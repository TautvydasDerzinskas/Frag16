// The launcher (index.html; design/game-client.html, option B): the game files on the first run, then Who's playing?
// and Servers. A join gets its server ready and opens the game page (game.html), which comes back here on Servers
// when the match ends, with why in a toast. A frag16:// link opens Who's playing? naming its server, and Next joins it.
import { useCallback, useEffect, useMemo, useState } from "react";
import { LogoIcon } from "@/components/Icons";
import { openProfileBook } from "@/lib/game/setup/profileBook";
import { touchesProfiles } from "@/lib/game/setup/profileStore";
import type { PlayerProfile } from "@/lib/game/setup/profiles";
import type { ClientApi, GameFilesStatus } from "../../shared/api";
import { type JoinRequest, prepareJoin, takeNote, takePassedLink } from "../join";
import { Backdrop } from "./Backdrop";
import { FilesScreen } from "./FilesScreen";
import { JoinCard, type JoinPhase } from "./JoinCard";
import css from "./Launcher.module.scss";
import type { ServerRow } from "./list";
import { readPins, togglePin } from "./pins";
import { ServersScreen } from "./ServersScreen";
import { UpdatesDrawer, useUpdates, VersionButton } from "./Updates";
import { type LinkTarget, WhoScreen } from "./WhoScreen";

/** A server to join, with what the list says about it when it's listed. */
type JoinTarget = { address: string; name: string; listed?: JoinRequest["listed"] };

type Props = { api: ClientApi; local: Storage; session: Storage };

export function Launcher({ api, local, session }: Props) {
  const book = useMemo(
    () =>
      openProfileBook({
        local,
        session,
        // The launcher keeps no admin secret: each server's is the game page's (game/main.tsx).
        server: "client",
        watch: (onChange) => {
          const onStorage = (e: StorageEvent) => {
            if (e.storageArea === local && touchesProfiles(e.key)) onChange();
          };
          window.addEventListener("storage", onStorage);
          return () => window.removeEventListener("storage", onStorage);
        },
      }),
    [local, session],
  );
  const [profiles, setProfiles] = useState(() => book.list());
  const reread = useCallback(() => setProfiles(book.list()), [book]);
  useEffect(() => book.watch(reread), [book, reread]);
  const [picked, setPicked] = useState<string | undefined>(() => book.tab().profile?.id);
  const profile = profiles.find((p) => p.id === picked) ?? book.tab().profile;
  const pick = useCallback(
    (id: string) => {
      book.choose(id);
      setPicked(id);
    },
    [book],
  );

  // Back from a match, this window has chosen who's playing: it opens on Servers.
  const [screen, setScreen] = useState<"who" | "servers">(() => (book.tab().chosen ? "servers" : "who"));
  const [busy, setBusy] = useState(false);

  const [files, setFiles] = useState<GameFilesStatus | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    void api.gameFiles.status().then(setFiles);
    return api.gameFiles.onChange(setFiles);
  }, [api]);
  // With the game here, only the map pack can be missing: it comes on its own, unless it failed or was stopped.
  useEffect(() => {
    if (files?.game && !files.mapPack && !files.installing && !files.note) void api.gameFiles.install();
  }, [api, files]);
  const ready = !!files?.game && files.mapPack;

  const [pins, setPins] = useState(() => readPins(local));
  const togglePinned = useCallback((address: string) => setPins(togglePin(local, address)), [local]);

  const [link, setLink] = useState<LinkTarget | null>(null);
  useEffect(() => {
    // A link that came mid-match, the game page handed back; otherwise the one the main process holds, if any.
    const passed = takePassedLink(session);
    const take = (first?: string) =>
      void (first ? Promise.resolve(first) : api.links.take()).then((address) => {
        if (!address) return;
        setLink({ address });
        setScreen("who");
        api.servers.probe(address).then(
          (probe) =>
            probe && setLink((l) => (l?.address === address ? { address, name: probe.name, map: probe.map } : l)),
          () => {},
        );
      });
    take(passed);
    return api.links.onLink(() => take());
  }, [api, session]);

  const updates = useUpdates(api);
  const [showUpdates, setShowUpdates] = useState(false);

  const [toast, setToast] = useState<string | null>(() => {
    const note = takeNote(session);
    return note ? `${note.server}: ${note.reason}` : null;
  });
  useEffect(() => {
    if (!toast) return;
    const gone = setTimeout(() => setToast(null), 8000);
    return () => clearTimeout(gone);
  }, [toast]);

  const [joining, setJoining] = useState<{ target: JoinTarget; who: PlayerProfile; phase: JoinPhase } | null>(null);
  const prepare = (target: JoinTarget, who: PlayerProfile, password: string | undefined) => {
    setJoining({ target, who, phase: { kind: "preparing", progress: null } });
    book.save(who.id, { used: Date.now() });
    pick(who.id);
    const request = { address: target.address, profile: who.id, password, listed: target.listed };
    prepareJoin(api, session, request, (progress) =>
      setJoining((j) => j && { ...j, phase: { kind: "preparing", progress } }),
    ).then(
      () => location.assign("game.html"),
      (error: unknown) =>
        setJoining((j) => j && { ...j, phase: { kind: "failed", message: (error as Error).message } }),
    );
  };
  const join = (target: JoinTarget, who: PlayerProfile | undefined = profile) => {
    if (!who) return setScreen("who");
    if (who.password.kind === "ask") setJoining({ target, who, phase: { kind: "password" } });
    else prepare(target, who, undefined);
  };
  const joinRow = (row: ServerRow) =>
    join({
      address: row.address,
      name: row.name,
      listed: row.listed ? { name: row.name, country: row.country, mode: row.mode } : undefined,
    });
  /** Next, as `id` (the profile picked, unless a key or a double-click on another said). */
  const next = (id: string | undefined = profile?.id) => {
    const who = profiles.find((p) => p.id === id);
    if (!who) return;
    pick(who.id);
    if (link) join({ address: link.address, name: link.name || link.address }, who);
    else setScreen("servers");
  };

  return (
    <main className={css.launcher}>
      <header className={css.top}>
        <LogoIcon width={18} height={18} />
        <span>FRAG16</span>
        {updates ? (
          <VersionButton view={updates} onOpen={() => setShowUpdates(true)} />
        ) : (
          <span className={css.version}>{api.version}</span>
        )}
      </header>
      {!files ? (
        <Backdrop map="de_dust2" dim />
      ) : !ready ? (
        <FilesScreen api={api} status={files} problem={problem} onProblem={setProblem} />
      ) : screen === "servers" && profile && !link ? (
        <ServersScreen
          api={api}
          profile={profile}
          pins={pins}
          onTogglePin={togglePinned}
          onSwitch={() => setScreen("who")}
          onJoin={joinRow}
          busy={busy || joining !== null}
        />
      ) : (
        <WhoScreen
          book={book}
          profiles={profiles}
          onChanged={reread}
          picked={profile?.id}
          onPick={pick}
          onNext={next}
          link={link}
          onDropLink={() => setLink(null)}
          onBusy={setBusy}
          blocked={joining !== null}
        />
      )}
      {joining && (
        <JoinCard
          server={joining.target.name}
          profile={joining.who.setup.name}
          phase={joining.phase}
          onPassword={(password) => prepare(joining.target, joining.who, password)}
          onBack={() => setJoining(null)}
        />
      )}
      {showUpdates && updates && (
        <UpdatesDrawer
          view={updates}
          // The answer comes back through onChange, as every check's does.
          onCheck={() => void api.updates.check().catch(() => {})}
          onClose={() => setShowUpdates(false)}
        />
      )}
      {toast && (
        <div className={css.toast} role="status">
          {toast}
          <button type="button" aria-label="Dismiss" onClick={() => setToast(null)}>
            ×
          </button>
        </div>
      )}
    </main>
  );
}
