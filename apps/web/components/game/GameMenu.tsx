"use client";

// The Esc menu (design/pause-menu.html, C): the game and its HUD under darkened glass, and in the middle a live line
// saying the match goes on, the server, a big Resume and the rest as tiles. The game screen opens it on Esc, and when
// full screen ends without its own button; lib/game/gameMenu works out what it offers. While open it keeps the
// keyboard: the arrows and Tab move through it, Enter and Space press, F2 opens the admin bar, and only key ups reach
// the game, so a key held as it opened is let go.
import { type MutableRefObject, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { copyText } from "@/lib/game/clipboard";
import { matchLine, menuFocus, type MenuItem, menuItems, type MenuNote, pictureFocus } from "@/lib/game/gameMenu";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import {
  CheckIcon,
  ExitFullscreenIcon,
  FullscreenIcon,
  LeaveIcon,
  LinkIcon,
  PictureIcon,
  PlayIcon,
  PowerIcon,
  ShieldIcon,
} from "../Icons";
import { BRIGHTNESS, GAMMA, type Picture, showBrightness, showGamma, snap } from "@/lib/game/setup/picture";
import { Slider } from "./setup/controls";
import css from "./GameMenu.module.scss";

/** What a client adds to the menu. */
export type GameMenuExtras = {
  /** The link Copy invite link copies; there's no such item without one. */
  invite?: string;
  /** The desktop app's Quit, with its keys there (⌘Q on a Mac), if it has any. */
  quit?: { run: () => void; keys?: string };
  /** Where the desktop app downloads: the line under the menu points there when the browser takes Esc. */
  appHref?: string;
};

/** What the screen does for an item; Copy invite link and Quit the menu does itself. */
export type MenuPick = Exclude<MenuItem, "invite" | "quit">;

type Props = {
  server: string;
  map: string;
  /** Whether the page is full screen; null where there's none to switch (see MenuContext). */
  fullscreen: boolean | null;
  note: MenuNote;
  extras: GameMenuExtras;
  /** Where Leave server goes, as the client names it ("Back to servers"). */
  leaveTo: string;
  /** The full screen shortcut as this keyboard labels it. */
  fullscreenKeys: string;
  onPick: (item: MenuPick) => void;
  /** The match, for the live line and the admin bar; none before the game's own screens attach. */
  store?: MatchStore;
  /** The picture as set now; the Picture item is offered with `onPicture`, which changes it in the running game. */
  picture?: Picture;
  onPicture?: (picture: Picture) => void;
  /**
   * Set to a function that goes back from the Picture panel to the tiles and returns true, or returns false when the
   * tiles are showing: the game screen asks it first on Esc.
   */
  back?: MutableRefObject<(() => boolean) | null>;
};

type Copy = "idle" | "copied" | "failed";
const COPY_SHOWN_MS = 2000;

const noStore = () => () => {};

/** Whether the admin command bar is ours, without a match to ask. */
function useAdmin(store: MatchStore | undefined): boolean {
  return useSyncExternalStore(
    store?.subscribe ?? noStore,
    () => {
      const admin = store?.get().admin;
      return !!admin && admin.role !== "none";
    },
    () => false,
  );
}

/** The live line: the match goes on under the menu, with the round's clock, the score and our health. */
function LiveLine({ store }: { store: MatchStore }) {
  const state = useMatch(store, (s) => s);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);
  const { clock, sides, health } = matchLine(state, now);
  const [t, ct] = sides;
  return (
    <p className={css.live}>
      <i className={css.dot} aria-hidden="true" />
      <span className={css.say}>The match goes on</span>
      {clock !== null && <b>{clock}</b>}
      <span>
        <b className={css.t}>
          {t.name} {t.score}
        </b>{" "}
        :{" "}
        <b className={css.ct}>
          {ct.score} {ct.name}
        </b>
      </span>
      {health !== null && <b>{health} HP</b>}
    </p>
  );
}

function Note({ note, appHref }: { note: MenuNote; appHref?: string }) {
  if (note === null) return null;
  let text: ReactNode;
  if (note === "holdToLeave")
    text = (
      <>
        Still in full screen. Hold <kbd>Esc</kbd> to leave it.
      </>
    );
  else if (note === "heldEsc") text = "Holding Esc leaves full screen; a short press opens this menu.";
  else
    text = (
      <>
        This browser takes the game out of full screen on Esc.{" "}
        {appHref ? (
          <>
            Chrome, Edge and the{" "}
            <a href={appHref} target="_blank" rel="noopener">
              Frag16 app
            </a>{" "}
            keep the game in.
          </>
        ) : (
          "Chrome and Edge keep the game in."
        )}
      </>
    );
  return <p className={css.note}>{text}</p>;
}

export function GameMenu({
  server,
  map,
  fullscreen,
  note,
  extras,
  leaveTo,
  fullscreenKeys,
  onPick,
  store,
  picture,
  onPicture,
  back,
}: Props) {
  const root = useRef<HTMLElement>(null);
  const resume = useRef<HTMLButtonElement>(null);
  const admin = useAdmin(store);
  const [copy, setCopy] = useState<Copy>("idle");
  const [panel, setPanel] = useState(false);
  const panelOpen = useRef(panel);
  panelOpen.current = panel;
  const items = menuItems({
    fullscreen,
    picture: !!picture && !!onPicture,
    admin,
    invite: !!extras.invite,
    quit: !!extras.quit,
  });
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => resume.current?.focus({ preventScroll: true }), []);

  useEffect(() => {
    if (!back) return;
    back.current = () => {
      if (!panelOpen.current) return false;
      setPanel(false);
      return true;
    };
    return () => {
      back.current = null;
    };
  }, [back]);

  // Opening the panel puts focus on its first slider; going back, on the Picture tile.
  useEffect(() => {
    const at = root.current;
    if (!at) return;
    if (panel) at.querySelector<HTMLElement>('input[type="range"]')?.focus({ preventScroll: true });
    else at.querySelector<HTMLElement>("[data-picture]")?.focus({ preventScroll: true });
  }, [panel]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Esc is the game screen's, which closes the menu; key ups go on to the game.
      if (e.type === "keyup" || e.code === "Escape") return;
      e.stopImmediatePropagation();
      if (e.type !== "keydown") return;
      if (e.code === "F2" && admin) {
        e.preventDefault();
        if (!e.repeat) pick.current("admin");
        return;
      }
      const all = [...(root.current?.querySelectorAll<HTMLElement>("button, a[href], input") ?? [])];
      const at = all.indexOf(document.activeElement as HTMLElement);
      const to = panelOpen.current
        ? pictureFocus(e.key, e.shiftKey, at, all.length)
        : menuFocus(e.key, e.shiftKey, at, all.length);
      if (to === null) return;
      e.preventDefault();
      all[to]?.focus();
    };
    window.addEventListener("keydown", onKey, { capture: true });
    window.addEventListener("keypress", onKey, { capture: true });
    return () => {
      window.removeEventListener("keydown", onKey, { capture: true });
      window.removeEventListener("keypress", onKey, { capture: true });
    };
  }, [admin]);

  useEffect(() => {
    if (copy === "idle") return;
    const back = setTimeout(() => setCopy("idle"), COPY_SHOWN_MS);
    return () => clearTimeout(back);
  }, [copy]);

  const invite = async () => {
    if (!extras.invite) return;
    const button = document.activeElement as HTMLElement | null;
    const worked = await copyText(extras.invite, { clipboard: navigator.clipboard, document });
    // The copy command selects a box of its own, which takes focus from the button.
    button?.focus({ preventScroll: true });
    setCopy(worked ? "copied" : "failed");
  };

  const tile = (item: Exclude<MenuItem, "resume">) => {
    const tiles: Record<typeof item, { icon: ReactNode; label: string; title: string; keys?: string }> = {
      fullscreen: {
        icon: <FullscreenIcon />,
        label: "Full screen",
        title: "Back to the game, in full screen",
        keys: fullscreenKeys,
      },
      exitFullscreen: {
        icon: <ExitFullscreenIcon />,
        label: "Exit full screen",
        title: "Play in the window",
        keys: note === "holdToLeave" ? "Hold Esc" : fullscreenKeys,
      },
      picture: { icon: <PictureIcon />, label: "Picture", title: "Brightness and gamma" },
      admin: { icon: <ShieldIcon />, label: "Admin menu", title: "The admin command bar", keys: "F2" },
      invite: {
        icon: copy === "copied" ? <CheckIcon /> : <LinkIcon />,
        label: copy === "copied" ? "Link copied" : copy === "failed" ? "Couldn't copy" : "Copy invite link",
        title: extras.invite ?? "",
      },
      leave: { icon: <LeaveIcon />, label: "Leave server", title: leaveTo },
      quit: { icon: <PowerIcon />, label: "Quit Frag16", title: "Close Frag16", keys: extras.quit?.keys },
    };
    const { icon, label, title, keys } = tiles[item];
    const press =
      item === "invite"
        ? () => void invite()
        : item === "quit"
          ? () => extras.quit?.run()
          : item === "picture"
            ? () => setPanel(true)
            : () => onPick(item);
    return (
      <button
        key={item}
        type="button"
        className={css.tile}
        title={title}
        onClick={press}
        data-picture={item === "picture" ? "" : undefined}
      >
        {icon}
        <span>{label}</span>
        {keys && <kbd>{keys}</kbd>}
      </button>
    );
  };

  if (panel && picture && onPicture)
    return (
      <div className={`${css.cover} ${css.clear}`}>
        <section ref={root} className={css.panel} role="dialog" aria-modal="true" aria-label="Picture">
          <h2>Picture</h2>
          <div className={css.row}>
            <span>Brightness</span>
            <Slider
              label="Brightness"
              {...BRIGHTNESS}
              value={picture.brightness}
              onChange={(v) => onPicture({ ...picture, brightness: snap(BRIGHTNESS, v) })}
              show={showBrightness}
            />
          </div>
          <div className={css.row}>
            <span>Gamma</span>
            <Slider
              label="Gamma"
              {...GAMMA}
              value={picture.gamma}
              onChange={(v) => onPicture({ ...picture, gamma: snap(GAMMA, v) })}
              show={showGamma}
            />
          </div>
          <small>Saved for your next game. Some of the change may only show fully on the next map.</small>
          <button type="button" className={css.tile} onClick={() => setPanel(false)}>
            <span>Back</span>
            <kbd>Esc</kbd>
          </button>
        </section>
      </div>
    );

  return (
    <div className={css.cover}>
      <section ref={root} className={css.menu} role="dialog" aria-modal="true" aria-label={`Menu: ${server}`}>
        {store && <LiveLine store={store} />}
        <h2 className={css.who}>
          <b>{server}</b> <span>{map}</span>
        </h2>
        <button ref={resume} type="button" className={css.resume} onClick={() => onPick("resume")}>
          <PlayIcon />
          <span className={css.label}>Resume</span>
          <small>Back to the game</small>
          <kbd>Esc</kbd>
        </button>
        <div className={css.tiles}>{items.filter((i) => i !== "resume").map(tile)}</div>
        <p className={css.said} role="status">
          {copy === "copied" ? "Invite link copied" : copy === "failed" ? "Couldn't copy the invite link" : ""}
        </p>
        <Note note={note} appHref={extras.appHref} />
      </section>
    </div>
  );
}
