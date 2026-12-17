"use client";

import { useState } from "react";
import { inventory, type InventoryItem } from "@/lib/game/match/inventory";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { useCountUp } from "./useCountUp";
import { AmmoIcon, WeaponIcon } from "./weaponIcons";
import css from "./Inventory.module.scss";

function Item({ item, onDraw }: { item: InventoryItem; onDraw: () => void }) {
  const count = useCountUp(item.count ?? 0, 260);
  return (
    <span className={css.item} aria-hidden="true" onAnimationEnd={onDraw}>
      {item.count !== undefined && (item.key !== 4 || count > 1) && (
        <span className={css.reserve}>
          {item.key === 4 ? "×" : <AmmoIcon />}
          {count}
        </span>
      )}
      <WeaponIcon icon={item.icon} />
    </span>
  );
}

// Keep the number steady through a swap. Only a different weapon in this slot replaces the picture.
function Slot({ item }: { item: InventoryItem }) {
  const [icon, setIcon] = useState(item.icon);
  const [previous, setPrevious] = useState<InventoryItem["icon"] | null>(null);
  if (icon !== item.icon) {
    setPrevious(icon);
    setIcon(item.icon);
  }
  const count = item.count === undefined ? "" : item.key === 4 ? `, ×${item.count}` : `, ${item.count} in reserve`;
  return (
    <li
      aria-label={`${item.key} · ${item.name}${count}`}
      aria-current={item.active || undefined}
      className={css.slot}
      data-icon={item.icon}
    >
      {previous && (
        <span key={previous} className={css.outgoing} aria-hidden="true">
          <WeaponIcon icon={previous} />
        </span>
      )}
      <Item key={item.icon} item={item} onDraw={() => setPrevious(null)} />
      <b aria-hidden="true">{item.key}</b>
    </li>
  );
}

export function Inventory({ store }: { store: MatchStore }) {
  const bits = useMatch(store, (s) => s.weaponBits);
  const ammo = useMatch(store, (s) => s.ammo);
  const active = useMatch(store, (s) => s.hud.weapon);
  const nightVision = useMatch(store, (s) => s.hud.nightVision);
  const gunGame = useMatch(store, (s) => s.gunGame !== null);
  const items = inventory(bits, ammo, active, nightVision);
  if (!items.length) return null;
  return (
    <ul className={css.inventory} aria-label="Inventory" data-level-card={gunGame || undefined}>
      {items.map((item) => (
        <Slot key={item.key === 4 ? item.icon : item.key} item={item} />
      ))}
    </ul>
  );
}
