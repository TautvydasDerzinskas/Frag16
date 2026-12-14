"use client";

// CSDM's loadout screen (design/hud-game-modes.html, option B), the buy screen without prices: the categories on the
// left, the chosen one's guns on the right, and the guns picked so far in its head. A primary weapon moves on to the
// pistols, and a pistol takes the guns; Enter takes them as they are. Keys work as listed (lib/game/match/csdm.ts
// loadoutKey); a click does the same when the mouse is free. The guns are free, and come back with us every time.
import type { Pictures } from "@/lib/game/model/pictures";
import { GUN_GROUPS, type LoadoutScreen as Screen, loadoutName } from "@/lib/game/match/csdm";
import { GameImage } from "./GamePictures";
import css from "./Overlay.module.scss";
import mode from "./ModeHud.module.scss";

export function LoadoutScreen({
  pictures,
  screen,
  choose,
  pick,
  take,
}: {
  pictures: Pictures;
  screen: Screen;
  /** Opens a category, or goes back to the list with null. */
  choose: (group: number | null) => void;
  /** Picks the gun at `index` (from 1) in the open category. */
  pick: (index: number) => void;
  /** Takes the guns picked so far. */
  take: () => void;
}) {
  const chosen = GUN_GROUPS.find((g) => g.key === screen.group);
  const { draft } = screen;
  const any = draft.primary !== null || draft.pistol !== null;
  return (
    <div className={css.buy}>
      <section className={`${css.glass} ${css.buyCats}`} aria-label="Your guns">
        <div className={css.head}>
          Your guns<span className={css.hint}>free, every time</span>
        </div>
        {GUN_GROUPS.map((g) => (
          <button
            key={g.key}
            type="button"
            className={`${css.cat} ${g.key === screen.group ? css.on : ""}`}
            aria-pressed={g.key === screen.group}
            onClick={() => choose(g.key === screen.group ? null : g.key)}
          >
            <kbd>{g.key}</kbd>
            <span className={css.catPic}>
              <GameImage pictures={pictures} path={g.guns[0]!.image} alt="" />
            </span>
            <span>{g.title}</span>
          </button>
        ))}
        <button type="button" className={`${mode.takeGuns}`} disabled={!any} onClick={take}>
          <kbd>Enter</kbd>
          <span>{any ? loadoutName(draft) : "Pick a gun"}</span>
        </button>
        <p className={css.foot}>Esc closes · new guns come now if you just spawned, else next time</p>
      </section>
      {chosen && (
        <section className={`${css.glass} ${css.buyItems}`} aria-label={chosen.title}>
          <div className={css.head}>
            {chosen.key} · {chosen.title}
            <span className={css.hint}>press 1–{chosen.guns.length}</span>
          </div>
          <div className={css.bigTiles}>
            {chosen.guns.map((gun, i) => {
              const on = (chosen.slot === "pistol" ? draft.pistol : draft.primary) === gun.id;
              return (
                <button
                  key={gun.id}
                  type="button"
                  className={`${css.bigTile} ${on ? mode.chosen : ""}`}
                  aria-pressed={on}
                  onClick={() => pick(i + 1)}
                >
                  <span className={css.bigPic}>
                    <GameImage pictures={pictures} path={gun.image} alt="" />
                  </span>
                  <span className={css.name}>
                    <kbd>{i + 1}</kbd>
                    {gun.name}
                  </span>
                  <span className={css.price}>{on ? "Chosen" : chosen.slot === "pistol" ? "Pistol" : "Primary"}</span>
                </button>
              );
            })}
          </div>
          <p className={css.foot}>Backspace: categories</p>
        </section>
      )}
    </div>
  );
}
