"use client";

// CSDM's compact list (design/csdm-guns.html, B). Clicks and number keys share the same steps.
import type { CSSProperties } from "react";
import { loadingArt } from "@/lib/game/loadingArt";
import {
  findGun,
  GUN_GROUPS,
  type Loadout,
  loadoutKey,
  type LoadoutKey,
  loadoutName,
  type LoadoutScreen as Screen,
} from "@/lib/game/match/csdm";
import type { Pictures } from "@/lib/game/model/pictures";
import { CsdmEmblem, CsdmTitle } from "../CsdmTitle";
import { GameImage } from "./GamePictures";
import { WeaponIcon } from "./weaponIcons";
import css from "./Loadout.module.scss";

export function LoadoutScreen({
  pictures,
  portraits,
  screen,
  immediate,
  step,
}: {
  pictures: Pictures;
  portraits?: string;
  screen: Screen;
  immediate: boolean;
  step: (result: LoadoutKey) => void;
}) {
  const art = loadingArt("csdm", portraits);
  const group = GUN_GROUPS.find((g) => g.key === screen.group);
  const { draft } = screen;
  const active = group?.slot ?? "primary";
  const press = (code: string, digit: number | null = null) => step(loadoutKey(screen, code, digit));
  const select = (digit: number) => press(`Digit${digit}`, digit);

  return (
    <section className={css.picker} aria-label="Your guns" data-step={active}>
      <div className={css.banner} style={art ? ({ "--scene": `url("${art.image}")` } as CSSProperties) : undefined}>
        <CsdmTitle compact />
        <button type="button" aria-label="Close picker" onClick={() => press("Escape")}>
          ×
        </button>
      </div>
      <div className={css.slots}>
        {(["primary", "pistol"] as const).map((slot) => (
          <button
            type="button"
            key={slot}
            aria-pressed={slot === active}
            onClick={() => step({ screen: { ...screen, group: slot === "pistol" ? 1 : null } })}
          >
            <small>{slot}</small>
            <strong>
              {findGun(draft[slot], slot)?.name ?? (slot === "primary" ? "Select weapon" : "Team default")}
            </strong>
          </button>
        ))}
      </div>
      <h2 className={css.top} aria-live="polite">
        <CsdmEmblem />
        {active === "pistol" ? "Choose a pistol" : (group?.title ?? "Choose a category")}
      </h2>
      <div className={css.choices}>
        {group
          ? group.guns.map((gun, i) => (
              <button
                type="button"
                key={gun.id}
                aria-pressed={draft[group.slot] === gun.id}
                onClick={() => select(i + 1)}
              >
                <kbd>{i + 1}</kbd>
                {gun.name}
                <GameImage pictures={pictures} path={gun.image} alt="" fallback={<WeaponIcon icon={gun.id} />} />
              </button>
            ))
          : GUN_GROUPS.map((g) => (
              <button type="button" key={g.key} onClick={() => select(g.key)}>
                <kbd>{g.key}</kbd>
                {g.title}
                <small>{g.guns.length}</small>
                <WeaponIcon icon={g.icon} />
              </button>
            ))}
      </div>
      <footer>
        <span>{immediate ? "Equip now" : "Applies next spawn"}</span>
        {group && (
          <button type="button" onClick={() => press("Backspace")}>
            ← Back
          </button>
        )}
        {draft.primary ? (
          <button type="button" className={css.confirm} onClick={() => press("Enter")}>
            Enter · Equip
          </button>
        ) : (
          <button type="button" onClick={() => press("Escape")}>
            Esc · Close
          </button>
        )}
      </footer>
    </section>
  );
}

export function QuickBar({ guns, change }: { guns: Loadout | null; change: () => void }) {
  return (
    <button className={css.quick} type="button" onClick={change}>
      <CsdmEmblem />
      <span>
        <small>{guns ? "Your guns" : "No guns chosen"}</small>
        {guns ? loadoutName(guns) : "Your team's pistol"}
      </span>
      <kbd>B</kbd> Change
    </button>
  );
}
