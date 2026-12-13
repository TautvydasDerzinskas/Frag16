"use client";

import { useEffect } from "react";

/** Moves `now` on at `at` (ms, Date.now() based), when what the component shows runs out; never when null. */
export function useWake(at: number | null, setNow: (now: number) => void): void {
  useEffect(() => {
    if (at === null) return;
    const wait = setTimeout(() => setNow(Date.now()), Math.max(0, at - Date.now()) + 20);
    return () => clearTimeout(wait);
  }, [at, setNow]);
}
