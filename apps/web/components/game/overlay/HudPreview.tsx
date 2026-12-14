"use client";

// The in-game HUD over a stand-in for the game, in one moment of a match at a time (lib/game/match/preview.ts).
// Picking a moment plays its messages again, so its banner and feed show from the start. Game pictures come from the
// dev content server (tools/dev-content): its game files, then the dev game server's own. It renders only in the
// browser: every moment depends on the time it's shown at. The admin moments open the command bar, which takes its keys
// here as it does in the game (lib/game/match/adminBar); its commands go nowhere. So does the chat box's line.
import { useEffect, useMemo, useState } from "react";
import type { FrameCounter } from "@/lib/game/engine/frames";
import type { PlayerSource } from "@/lib/game/engine/players";
import type { ViewSource } from "@/lib/game/engine/view";
import { blobUrl, picturesFrom } from "@/lib/game/model/pictures";
import { type Bar, barKey, barView, CLOSED_BAR, openBar } from "@/lib/game/match/adminBar";
import { type ChatAudience, chatBoxKey } from "@/lib/game/match/chatBox";
import {
  MOMENTS,
  type Moment,
  PREVIEW_ME,
  PREVIEW_PLAYERS,
  PREVIEW_VIEW,
  previewBar,
  previewChatBox,
  previewState,
} from "@/lib/game/match/preview";
import { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { zombieShop } from "@/lib/game/match/zombieShop";
import { AdminBar } from "./AdminBar";
import { Hud } from "./Hud";
import { TextMenu } from "./Menus";
import { RadioCard } from "./RadioCard";
import { ZombieShop } from "./ZombieShop";
import overlay from "./Overlay.module.scss";
import css from "./HudPreview.module.scss";

const players: PlayerSource = { read: () => PREVIEW_PLAYERS };
// A still camera for the radar, and a steady frame rate for the FPS counter.
const view: ViewSource = { read: () => PREVIEW_VIEW };
const frames: FrameCounter = { drew: () => {}, tick: () => {}, fps: () => 62 };

/** A ZP menu, radio menu or other plugin menu the moment opened, as the game would show it; picks go nowhere here. */
function PreviewShop({ store, pictures }: { store: MatchStore; pictures: ReturnType<typeof picturesFrom> }) {
  const menu = useMatch(store, (s) => s.menu);
  const packs = useMatch(store, (s) => s.zombie?.ammoPacks ?? 0);
  if (menu?.kind === "text" && menu.radio)
    return <RadioCard radio={menu.radio} menu={menu.menu} keys={menu.keys} pick={() => {}} run={() => {}} />;
  if (menu?.kind !== "text") return null;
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

export function HudPreview({ initial, content }: { initial: Moment; content: string }) {
  const [moment, setMoment] = useState(initial);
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
        barView(s.admin, PREVIEW_PLAYERS, s.players),
      );
      if (step.take) e.preventDefault();
      setBar(step.bar);
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [bar, store]);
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
      <div className={css.stage}>
        {store && (
          <div className={overlay.overlay}>
            <Hud
              store={store}
              me={PREVIEW_ME}
              players={players}
              pictures={pictures}
              command={() => {}}
              onAdmin={() => setBar((b) => openBar(b, store.get().admin?.role ?? "none"))}
              view={view}
              frames={frames}
              fps
              chatBox={chat ? { ...chat, team: "CT", onText: (text) => setChat({ ...chat, text }) } : null}
            />
            <PreviewShop store={store} pictures={pictures} />
            {bar.open && <AdminBar store={store} players={players} bar={bar} onStep={(step) => setBar(step.bar)} />}
          </div>
        )}
      </div>
    </main>
  );
}
