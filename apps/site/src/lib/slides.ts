// What moves a slideshow (scripts/slides.ts) from one picture to another: arrows and dots go round at either end, the
// keyboard steps or jumps, and a long enough sideways swipe steps.

/** The picture `index` comes to among `count`, going round at either end. */
export const wrap = (index: number, count: number): number => ((index % count) + count) % count;

/** The picture a key moves to from `at`: ← and → step, Home and End jump; undefined for any other key. */
export function keyStep(key: string, at: number, count: number): number | undefined {
  switch (key) {
    case "ArrowLeft":
      return wrap(at - 1, count);
    case "ArrowRight":
      return wrap(at + 1, count);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return undefined;
  }
}

/** A finger's drag as a step: 1 for the next picture (a swipe left), -1 for the one before, 0 for a scroll or a tap. */
export function swipeStep(dx: number, dy: number, least = 40): -1 | 0 | 1 {
  if (Math.abs(dx) < least || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? 1 : -1;
}
