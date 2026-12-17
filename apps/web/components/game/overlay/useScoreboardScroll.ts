import { useEffect, useRef } from "react";

export function useScoreboardScroll() {
  const list = useRef<HTMLDivElement>(null);

  // With pointer lock the canvas receives the wheel even over a long list.
  useEffect(() => {
    const scroll = (e: WheelEvent) => {
      const el = list.current;
      if (!el || !document.pointerLockElement || el.scrollHeight <= el.clientHeight || !e.deltaY || e.ctrlKey) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      el.scrollTop += e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1);
    };
    const page = (e: KeyboardEvent) => {
      const el = list.current;
      if (!el || el.scrollHeight <= el.clientHeight || (e.code !== "PageDown" && e.code !== "PageUp")) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      el.scrollTop += el.clientHeight * (e.code === "PageDown" ? 0.85 : -0.85);
    };
    window.addEventListener("wheel", scroll, { capture: true, passive: false });
    window.addEventListener("keydown", page, true);
    return () => {
      window.removeEventListener("wheel", scroll, true);
      window.removeEventListener("keydown", page, true);
    };
  }, []);

  return list;
}
