"use client";

import { useEffect, useRef, useState } from "react";
import { countUp } from "@/lib/game/match/war3";

/**
 * A count that runs up to a higher `value` over `ms`, so a gain shows as it lands. A lower value, or any change with
 * reduced motion, shows at once.
 */
export function useCountUp(value: number, ms = 700): number {
  const [shown, setShown] = useState(value);
  const current = useRef(value);
  useEffect(() => {
    const from = current.current;
    if (from === value) return;
    if (value < from || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      current.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function step(time) {
      const progress = (time - start) / ms;
      current.current = countUp(from, value, progress);
      setShown(current.current);
      if (progress < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, ms]);
  return shown;
}
