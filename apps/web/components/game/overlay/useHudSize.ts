"use client";

// Grows the in-game screens with the game picture (design/hud-scale-alive.html): sets --hud-size on the overlay from
// its own size, as hudSize works it out, whenever that changes. The stylesheets' hud(n) lengths follow it; React
// doesn't re-render for it. The game's own HUD takes the same number through hud_scale (lib/game/session.ts).
import { type RefObject, useLayoutEffect } from "react";
import { hudSize } from "@/lib/game/hudSize";

export function useHudSize(overlay: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const el = overlay.current;
    if (!el) return;
    const apply = (width: number, height: number) =>
      el.style.setProperty("--hud-size", String(hudSize({ width, height })));
    apply(el.clientWidth, el.clientHeight);
    const observer = new ResizeObserver(([entry]) => {
      if (entry) apply(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [overlay]);
}
