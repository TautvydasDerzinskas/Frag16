// Lay out the band normally. If a surviving row moved up, start it at its previous
// position and let it settle. offsetTop ignores transforms, so another gap can close
// while the first slide is running. Add the offsets without interrupting either fade.
type Row = Pick<HTMLElement, "offsetTop" | "animate">;

export function trackRows() {
  const tops = new WeakMap<Row, number>();
  return (rows: Row[], reducedMotion: boolean) => {
    for (const row of rows) {
      const top = row.offsetTop;
      const previous = tops.get(row);
      tops.set(row, top);
      if (reducedMotion || previous === undefined || previous <= top) continue;
      row.animate([{ transform: `translateY(${previous - top}px)` }, { transform: "translateY(0)" }], {
        composite: "add",
        duration: 240,
        easing: "cubic-bezier(0.2, 0.8, 0.3, 1)",
      });
    }
  };
}

/** React ref for the HUD band. Its children can change independently of the HUD's render. */
export function slideAnnouncements(band: HTMLDivElement | null) {
  if (!band) return;
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const track = trackRows();
  const measure = () =>
    track(
      Array.from(band.children).filter((row) => row instanceof HTMLElement),
      motion.matches,
    );
  // A message can replace another of the same height, or shrink in place (the map preview).
  const messages = new MutationObserver(measure);
  const size = new ResizeObserver(measure);
  messages.observe(band, { childList: true });
  size.observe(band);
  measure();
  return () => {
    messages.disconnect();
    size.disconnect();
  };
}
