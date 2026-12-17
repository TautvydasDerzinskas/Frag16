"use client";

import { type CSSProperties, useState } from "react";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { magazine } from "@/lib/game/match/weapons";
import css from "./Vitals.module.scss";

const symbols = {
  health: "M11 2h10v9h9v10h-9v9H11v-9H2V11h9z",
  armor: "M16 1l13 5v8q0 11-13 17Q3 25 3 14V6zm0 4L7 9v5q0 8 9 13z",
  ammo: "M3 25V10l3-6 3 6v15zm10 0V8l3-6 3 6v17zm10 0V10l3-6 3 6v15zM3 27h6v3H3zm10 0h6v3h-6zm10 0h6v3h-6z",
};

type MeterProps = {
  kind: keyof typeof symbols;
  value: number;
  label: string;
  capacity?: number;
  stripes?: number;
  reserve?: number;
  hit?: boolean;
};

function Meter({ kind, value, label, capacity = 100, stripes = 10, reserve, hit }: MeterProps) {
  const health = kind === "health";
  const style = { "--fill": Math.min(100, (100 * value) / capacity) + "%", "--stripes": stripes } as CSSProperties;
  return (
    <div
      className={`${css.meter} ${css[kind]}`}
      style={style}
      data-low={(health && value <= 25) || (kind === "ammo" && !value) || undefined}
      aria-label={`${label} ${value}${reserve === undefined ? "" : ` / ${reserve}`}`}
    >
      <svg aria-hidden="true" viewBox="0 0 32 32">
        <path fill="currentColor" fillRule="evenodd" d={symbols[kind]} />
      </svg>
      <div className={css.value}>
        <b>{value}</b>
        {reserve !== undefined && <span>/ {reserve}</span>}
        <small>{label}</small>
      </div>
      <div className={css.rail}>
        <i />
      </div>
      {health && value < 100 && (
        <div key={value} className={css.blood} data-hit={hit || undefined} aria-hidden="true">
          <i />
          <i />
          <i />
          {value <= 25 && <i />}
        </div>
      )}
    </div>
  );
}

export function Vitals({ store }: { store: MatchStore }) {
  const health = useMatch(store, (s) => s.hud.health);
  const armor = useMatch(store, (s) => s.hud.armor);
  // Only a loss starts the falling drops. Joining wounded and gaining HP leave them still.
  const [last, setLast] = useState({ health, hit: false });
  if (last.health !== health) setLast({ health, hit: health < last.health });
  return (
    <div className={css.vitals}>
      <Meter kind="health" value={health} label="HP" hit={last.hit} />
      <Meter kind="armor" value={armor} label="Armor" />
    </div>
  );
}

export function Ammunition({ store }: { store: MatchStore }) {
  const weapon = useMatch(store, (s) => s.hud.weapon);
  const clip = useMatch(store, (s) => s.hud.clip);
  const reserve = useMatch(store, (s) => s.hud.reserve);
  const gun = magazine(weapon, clip);
  return (
    gun && (
      <Meter
        kind="ammo"
        value={clip}
        label={gun.name}
        reserve={reserve}
        capacity={gun.capacity}
        stripes={gun.stripes}
      />
    )
  );
}
