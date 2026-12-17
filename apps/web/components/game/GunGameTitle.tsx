import type { ReactNode } from "react";
import css from "./GunGameTitle.module.scss";

/** Switchback's wordmark. The scoreboard puts the map and player count under it. */
export function GunGameTitle({ children }: { children: ReactNode }) {
  return (
    <div className={css.title}>
      <b>
        Gun<span>Game</span>
      </b>
      <small>{children}</small>
    </div>
  );
}
