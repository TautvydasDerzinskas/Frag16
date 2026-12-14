// The launcher's version check (design/client-updates.html, option A): the version in the top bar, lit amber with
// "0.24.0 is out" while a newer release changes the game, and the Updates drawer it opens: this version, the download
// for this system and how to install it, then What's new for players. The main process asks GitHub
// (main/updates.ts); Download is a link the browser opens (main/outside.ts).
import { useEffect, useRef, useState } from "react";
import type { ClientApi, ClientUpdates } from "../../shared/api";
import css from "./Updates.module.scss";
import { checkedAgo, installStep, KIND_LABEL, releaseDate, versionLabel, youHave } from "./updatesText";

/** What the main process says about updates, kept current. Null until it first answers. */
export function useUpdates(api: ClientApi): ClientUpdates | null {
  const [view, setView] = useState<ClientUpdates | null>(null);
  useEffect(() => {
    let live = true;
    void api.updates.view().then(
      (first) => live && setView(first),
      () => {},
    );
    const off = api.updates.onChange(setView);
    return () => {
      live = false;
      off();
    };
  }, [api]);
  return view;
}

/** The top bar's version, which opens the drawer. */
export function VersionButton({ view, onOpen }: { view: ClientUpdates; onOpen: () => void }) {
  const { text, lit } = versionLabel(view);
  return (
    <button
      type="button"
      className={lit ? `${css.version} ${css.lit}` : css.version}
      onClick={onOpen}
      aria-haspopup="dialog"
      title="Updates and what's new"
    >
      {lit && <i className={css.lamp} aria-hidden="true" />}
      <span>{text}</span>
      {lit && <b>Update</b>}
    </button>
  );
}

type DrawerProps = { view: ClientUpdates; onCheck: () => void; onClose: () => void };

/** The Updates drawer: a modal dialog on the right, under the top bar. Esc, × or a click beside it closes it. */
export function UpdatesDrawer({ view, onCheck, onClose }: DrawerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  // When it opened, for "Checked 5 minutes ago".
  const [openedAt] = useState(Date.now);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (!d.open) d.showModal();
    // A click beside the drawer lands on the dialog itself, behind its transparent backdrop. Esc and × are the keys'.
    const beside = (e: MouseEvent) => e.target === d && d.close();
    d.addEventListener("click", beside);
    return () => d.removeEventListener("click", beside);
  }, []);
  return (
    <dialog ref={dialog} className={css.drawer} aria-label="Updates" onClose={onClose}>
      <div className={css.inner}>
        <header className={css.head}>
          <h2>Updates</h2>
          <button type="button" className={css.close} onClick={() => dialog.current?.close()} aria-label="Close">
            ×
          </button>
        </header>
        <div className={css.body}>
          <VersionCard view={view} onCheck={onCheck} now={openedAt} />
          <h3 className={css.section}>What's new</h3>
          <WhatsNew view={view} />
        </div>
      </div>
    </dialog>
  );
}

function VersionCard({ view, onCheck, now }: { view: ClientUpdates; onCheck: () => void; now: number }) {
  if (view.status === "available" && view.download)
    return (
      <section className={css.card}>
        <p className={`${css.title} ${css.out}`}>
          <i className={css.lamp} aria-hidden="true" />
          Frag16 <span className={css.mono}>{view.latest}</span> is out
        </p>
        <p className={css.sub}>{youHave(view)}</p>
        <p className={css.get}>
          <a className="btn primary" href={view.download.url} target="_blank" rel="noreferrer">
            {view.download.system ? `Download for ${view.download.system}` : "Open its release page"}
          </a>
          {view.download.file && <span className={css.file}>{view.download.file}</span>}
        </p>
        <p className={css.step}>{installStep(view.download.system)} Your profiles, settings and game files stay.</p>
      </section>
    );
  if (view.status === "development")
    return (
      <section className={css.card}>
        <p className={css.title}>A local build</p>
        <p className={css.sub}>It has no version to compare, so it doesn't check for new ones.</p>
      </section>
    );
  const said =
    view.status === "checking"
      ? "Checking for a new version."
      : view.status === "unreachable"
        ? "Couldn't check for a new version: no answer from GitHub."
        : `Checked ${view.checkedAt === null ? "just now" : checkedAgo(view.checkedAt, now)}.`;
  return (
    <section className={css.card}>
      <p className={css.title}>
        Frag16 <span className={css.mono}>{view.running}</span>
        {view.status === "current" && " · Up to date"}
      </p>
      <p className={css.sub} role="status">
        {said}
      </p>
      {view.status !== "checking" && (
        <p className={css.get}>
          <button type="button" className="btn" onClick={onCheck}>
            Check now
          </button>
        </p>
      )}
    </section>
  );
}

function WhatsNew({ view }: { view: ClientUpdates }) {
  if (!view.releases.length)
    return (
      <p className={css.sub}>
        {view.status === "development" ? "Nothing to show in a local build." : "Shows once GitHub has answered."}
      </p>
    );
  return (
    <ol className={css.releases}>
      {view.releases.map(({ release, installed }) => (
        <li key={release.version} className={installed && release.version !== view.running ? css.old : undefined}>
          <p className={css.release}>
            <span className={css.mono}>{release.version}</span>
            <span className={css.when}>{releaseDate(release.publishedAt)}</span>
            {!installed && <span className={css.fresh}>New</span>}
            {release.version === view.running && <span className={css.have}>You have this</span>}
          </p>
          <ul>
            {release.notes.map((note) => (
              <li key={`${note.kind}:${note.text}`}>
                <span className={`${css.kind} ${css[note.kind] ?? ""}`}>{KIND_LABEL[note.kind]}</span>
                <span>{note.text}</span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
