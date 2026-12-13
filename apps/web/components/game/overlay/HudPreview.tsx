"use client";

// The in-game HUD over a stand-in for the game, in one moment of a match at a time (lib/game/match/preview.ts).
// Picking a moment plays its messages again, so its banner and feed show from the start. Game pictures come from the
// dev content server (tools/dev-content): its game files, then the dev game server's own. It renders only in the
// browser: every moment depends on the time it's shown at.
import { useEffect, useMemo, useState } from "react";
import type { PlayerSource } from "@/lib/game/engine/players";
import { blobUrl, picturesFrom } from "@/lib/game/model/pictures";
import { MOMENTS, type Moment, PREVIEW_ME, PREVIEW_PLAYERS, previewState } from "@/lib/game/match/preview";
import { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { zombieShop } from "@/lib/game/match/zombieShop";
import { Hud } from "./Hud";
import { TextMenu } from "./Menus";
import { RadioCard } from "./RadioCard";
import { ZombieShop } from "./ZombieShop";
import overlay from "./Overlay.module.scss";
import css from "./HudPreview.module.scss";

const players: PlayerSource = { read: () => PREVIEW_PLAYERS };

/** A ZP menu, radio menu or other plugin menu the moment opened, as the game would show it; picks go nowhere here. */
function PreviewShop({ store, pictures }: { store: MatchStore; pictures: ReturnType<typeof picturesFrom> }) {
  const menu = useMatch(store, (s) => s.menu);
  const packs = useMatch(store, (s) => s.zombie?.ammoPacks ?? 0);
  if (menu?.kind === "text" && menu.radio) return <RadioCard radio={menu.radio} menu={menu.menu} keys={menu.keys} pick={() => {}} run={() => {}} />;
  if (menu?.kind !== "text") return null;
  const shop = zombieShop(menu.text, menu.menu);
  if (!shop) return <TextMenu menu={menu.menu} keys={menu.keys} pick={() => {}} />;
  return <ZombieShop shop={shop} keys={menu.keys} packs={packs} pictures={pictures} myModel={PREVIEW_PLAYERS.find((p) => p.me)?.model} pick={() => {}} />;
}

export function HudPreview({ initial, content }: { initial: Moment; content: string }) {
  const [moment, setMoment] = useState(initial);
  const [store, setStore] = useState<MatchStore | null>(null);
  const pictures = useMemo(() => picturesFrom(async (path) => {
    for (const route of ["files", "custom"]) {
      const response = await fetch(`${content}/content/${route}/${path}`);
      if (response.ok) return new Uint8Array(await response.arrayBuffer());
    }
    return undefined;
  }, blobUrl), [content]);
  useEffect(() => {
    const store = new MatchStore();
    store.update(() => previewState(initial, Date.now()));
    setStore(store);
  }, [initial]);
  const show = (next: Moment) => {
    setMoment(next);
    store?.update(() => previewState(next, Date.now()));
  };
  return (
    <main className={css.page}>
      <h1 className={css.title}>HUD preview</h1>
      <div className={css.moments} role="group" aria-label="Moment">
        {(Object.keys(MOMENTS) as Moment[]).map((key) => (
          <button key={key} type="button" className={`btn sm ${key === moment ? "primary" : ""}`} aria-pressed={key === moment} onClick={() => show(key)}>
            {MOMENTS[key]}
          </button>
        ))}
      </div>
      <div className={css.stage}>
        {store && (
          <div className={overlay.overlay}>
            <Hud store={store} me={PREVIEW_ME} players={players} pictures={pictures} command={() => {}} />
            <PreviewShop store={store} pictures={pictures} />
          </div>
        )}
      </div>
    </main>
  );
}
