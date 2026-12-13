"use client";

import { useEffect, useState } from "react";

/**
 * Whether something that came at `at` (ms, Date.now() based) is still within its `ms` on screen; redraws once when it
 * runs out. Something newer than the last redraw shows at once.
 */
export function useShowing(at: number | null, ms: number): boolean {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (at === null) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, at + ms - Date.now()));
    return () => clearTimeout(timer);
  }, [at, ms]);
  return at !== null && now - at < ms;
}
