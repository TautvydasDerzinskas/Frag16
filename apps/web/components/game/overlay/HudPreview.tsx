"use client";

// The in-game HUD over a stand-in for the game, in one moment of a match at a time (lib/game/match/preview.ts).
// Picking a moment plays its messages again, so its banner and feed show from the start. Game pictures come from the
// dev content server (tools/dev-content): its game files, then the dev game server's own. It renders only in the
// browser: every moment depends on the time it's shown at. The admin moments open the command bar, which takes its keys
// here as it does in the game (lib/game/match/adminBar); its commands go nowhere. So does the chat box's line. A picture
// size lays the game out at a screen's size and shows it smaller, so the HUD grows as it would there
// (design/hud-scale-alive.html).
import { type CSSProperties, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import type { FrameCounter } from "@/lib/game/engine/frames";
import type { PlayerSource } from "@/lib/game/engine/players";
import type { ViewSource } from "@/lib/game/engine/view";
import { DEV_MAPS } from "@/lib/game/devMaps";
import { blobUrl, picturesFrom } from "@/lib/game/model/pictures";
import { type Bar, barKey, barView, CLOSED_BAR, openBar } from "@/lib/game/match/adminBar";
import { type ChatAudience, chatBoxKey } from "@/lib/game/match/chatBox";
import {
  MOMENTS,
  type Moment,
  type Picture,
  PICTURES,
  PREVIEW_GUNS,
  PREVIEW_ME,
  PREVIEW_PLAYERS,
  PREVIEW_SERVER,
  PREVIEW_VIEW,
  previewBar,
  previewBuy,
  previewChatBox,
  previewLoadout,
  previewMap,
  previewPlayers,
  previewState,
} from "@/lib/game/match/preview";
import { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { DEFAULT_RULES } from "@/lib/game/match/buy";
import { firstFocus, war3RaceMenu } from "@/lib/game/match/war3Races";
import { war3ShopMenu } from "@/lib/game/match/war3Shop";
import { zombieShop } from "@/lib/game/match/zombieShop";
import { AdminBar } from "./AdminBar";
import { Hud } from "./Hud";
import { Scoreboard } from "./Scoreboard";
import { radarOf } from "../mapArt";
import { LoadoutScreen, QuickBar } from "./Loadout";
import { BuyScreen, TextMenu } from "./Menus";
import { RacePicker } from "./RacePicker";
import { War3ShopAlone } from "./War3Shop";
import { RadioCard } from "./RadioCard";
import { useHudSize } from "./useHudSize";
import { ZombieShop } from "./ZombieShop";
import overlay from "./Overlay.module.scss";
import css from "./HudPreview.module.scss";

// A still camera for the radar over its map's picture (app/dev/maps), and a steady frame rate for the FPS counter.
const view: ViewSource = { read: () => PREVIEW_VIEW };
const frames: FrameCounter = { drew: () => {}, tick: () => {}, fps: () => 62 };

/**
 * A ZP menu, radio menu, War3FT's race menu or shop, or other plugin menu the moment opened, as the game would show it;
 * picks go nowhere here. A War3FT shop moment with the buy screen shows the shop as its category.
 */
function PreviewShop({
  store,
  moment,
  pictures,
}: {
  store: MatchStore;
  moment: Moment;
  pictures: ReturnType<typeof picturesFrom>;
}) {
  const menu = useMatch(store, (s) => s.menu);
  const packs = useMatch(store, (s) => s.zombie?.ammoPacks ?? 0);
  const war3 = useMatch(store, (s) => s.war3);
  const races = menu?.kind === "text" ? war3RaceMenu(menu.text) : undefined;
  const [focus, setFocus] = useState<number | null>(null);
  const buy = previewBuy(moment);
  if (buy) {
    const shop = menu?.kind === "text" ? (war3ShopMenu(menu.text) ?? null) : null;
    return (
      <BuyScreen
        store={store}
        pictures={pictures}
        team="CT"
        rules={DEFAULT_RULES}
        first={buy.first}
        choose={() => {}}
        buy={() => {}}
        war3={{ status: war3, shop, buy: () => {} }}
      />
    );
  }
  if (menu?.kind === "text" && menu.radio)
    return <RadioCard radio={menu.radio} menu={menu.menu} keys={menu.keys} pick={() => {}} run={() => {}} />;
  if (menu?.kind !== "text") return null;
  if (races)
    return (
      <RacePicker
        menu={races}
        keys={menu.keys}
        focus={focus ?? firstFocus(races)}
        portraits={DEV_MAPS}
        onFocus={setFocus}
        pick={() => {}}
      />
    );
  const war3Shop = war3ShopMenu(menu.text);
  if (war3Shop) return <War3ShopAlone store={store} shop={war3Shop} buy={() => {}} />;
  const shop = zombieShop(menu.text, menu.menu);
  if (!shop) return <TextMenu menu={menu.menu} keys={menu.keys} pick={() => {}} />;
  return (
    <ZombieShop
      shop={shop}
      keys={menu.keys}
      packs={packs}
      pictures={pictures}
      myModel={PREVIEW_PLAYERS.find((p) => p.me)?.model}
      pick={() => {}}
    />
  );
}

/** CSDM's quick bar just after a spawn, or its loadout screen; picks go nowhere here. */
function PreviewCsdm({
  store,
  moment,
  pictures,
}: {
  store: MatchStore;
  moment: Moment;
  pictures: ReturnType<typeof picturesFrom>;
}) {
  const spawnAt = useMatch(store, (s) => s.csdm?.spawnAt ?? null);
  const screen = previewLoadout(moment);
  if (screen)
    return <LoadoutScreen pictures={pictures} screen={screen} portraits={DEV_MAPS} immediate step={() => {}} />;
  return moment === "csdm" && spawnAt !== null ? <QuickBar guns={PREVIEW_GUNS} change={() => {}} /> : null;
}

/** How much smaller than its picture the game shows, to fit the stage's width; 1 for the page's own stand-in. */
function useFit(stage: RefObject<HTMLElement | null>, width: number | undefined): number {
  const [fit, setFit] = useState(1);
  useEffect(() => {
    const el = stage.current;
    if (!el || !width) return setFit(1);
    const measure = () => setFit(el.clientWidth / width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [stage, width]);
  return fit;
}

export function HudPreview({
  initial,
  content,
  picture: firstPicture = "fit",
}: {
  initial: Moment;
  content: string;
  picture?: Picture;
}) {
  const [moment, setMoment] = useState(initial);
  const players: PlayerSource = useMemo(() => ({ read: () => previewPlayers(moment) }), [moment]);
  const [picture, setPicture] = useState<Picture>(firstPicture);
  const size = PICTURES[picture];
  const stage = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const fit = useFit(stage, size.width);
  useHudSize(overlayRef);
  const [store, setStore] = useState<MatchStore | null>(null);
  const [bar, setBar] = useState<Bar>(() => previewBar(initial) ?? CLOSED_BAR);
  const [chat, setChat] = useState<{ audience: ChatAudience; text: string } | null>(() => previewChatBox(initial));
  const pictures = useMemo(
    () =>
      picturesFrom(async (path) => {
        for (const route of ["files", "custom"]) {
          const response = await fetch(`${content}/content/${route}/${path}`);
          if (response.ok) return new Uint8Array(await response.arrayBuffer());
        }
        return undefined;
      }, blobUrl),
    [content],
  );
  useEffect(() => {
    const store = new MatchStore();
    store.update(() => previewState(initial, Date.now()));
    setStore(store);
  }, [initial]);
  const show = (next: Moment) => {
    setMoment(next);
    store?.update(() => previewState(next, Date.now()));
    setBar(previewBar(next) ?? CLOSED_BAR);
    setChat(previewChatBox(next));
  };
  // The open chat box's keys, as the game's overlay gives them to it.
  useEffect(() => {
    if (!chat) return;
    const onKey = (e: KeyboardEvent) => {
      const action = chatBoxKey(e.code);
      if (action === "type") return;
      e.preventDefault();
      if (action === "switch") setChat({ ...chat, audience: chat.audience === "all" ? "team" : "all" });
      else setChat(null);
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [chat]);
  // The open bar's keys, as the game's overlay gives them to it.
  useEffect(() => {
    if (!bar.open || !store) return;
    const onKey = (e: KeyboardEvent) => {
      const box = e.target instanceof HTMLInputElement ? e.target : null;
      const s = store.get();
      const step = barKey(
        bar,
        { code: e.code, key: e.key, shift: e.shiftKey, caretAtEnd: !box || box.selectionEnd === box.value.length },
        barView(s.admin, previewPlayers(moment), s.players),
      );
      if (step.take) e.preventDefault();
      setBar(step.bar);
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [bar, store, moment]);
  return (
    <main className={css.page}>
      <h1 className={css.title}>HUD preview</h1>
      <div className={css.moments} role="group" aria-label="Moment">
        {(Object.keys(MOMENTS) as Moment[]).map((key) => (
          <button
            key={key}
            type="button"
            className={`btn sm ${key === moment ? "primary" : ""}`}
            aria-pressed={key === moment}
            onClick={() => show(key)}
          >
            {MOMENTS[key]}
          </button>
        ))}
      </div>
      <div className={css.moments} role="group" aria-label="Picture">
        {(Object.keys(PICTURES) as Picture[]).map((key) => (
          <button
            key={key}
            type="button"
            className={`btn sm ${key === picture ? "primary" : ""}`}
            aria-pressed={key === picture}
            onClick={() => setPicture(key)}
          >
            {PICTURES[key].label}
          </button>
        ))}
      </div>
      <div
        ref={stage}
        className={css.stage}
        style={size.width && size.height ? { aspectRatio: `${size.width} / ${size.height}` } : undefined}
      >
        <div
          className={size.width ? css.screen : css.fill}
          style={
            size.width && size.height
              ? ({ inlineSize: size.width, blockSize: size.height, transform: `scale(${fit})` } as CSSProperties)
              : undefined
          }
        >
          <div ref={overlayRef} className={overlay.overlay}>
            {store && (
              <>
                <Hud
                  store={store}
                  me={PREVIEW_ME}
                  players={players}
                  pictures={pictures}
                  portraits={DEV_MAPS}
                  command={() => {}}
                  onAdmin={() => setBar((b) => openBar(b, store.get().admin?.role ?? "none"))}
                  adminOpen={bar.open}
                  view={view}
                  radar={radarOf(previewMap(moment), DEV_MAPS)}
                  tv={{ server: PREVIEW_SERVER, map: previewMap(moment), roulette: true }}
                  frames={frames}
                  fps
                  chatBox={chat ? { ...chat, team: "CT", onText: (text) => setChat({ ...chat, text }) } : null}
                />
                <PreviewShop key={moment} store={store} moment={moment} pictures={pictures} />
                {(moment === "scoreboard" ||
                  moment === "war3Scoreboard" ||
                  moment === "zombieScoreboard" ||
                  moment === "csdmScoreboard" ||
                  moment === "csdmFreeForAll" ||
                  moment === "gunGameScoreboard") && (
                  <Scoreboard
                    key={moment}
                    store={store}
                    portraits={DEV_MAPS}
                    players={players}
                    serverName={PREVIEW_SERVER}
                    map={previewMap(moment)}
                  />
                )}
                <PreviewCsdm store={store} moment={moment} pictures={pictures} />
                {bar.open && <AdminBar store={store} players={players} bar={bar} onStep={(step) => setBar(step.bar)} />}
              </>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
