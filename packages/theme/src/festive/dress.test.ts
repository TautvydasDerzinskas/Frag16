import { describe, expect, it } from "vitest";
import { drawnSize, sameSpan } from "./dress.ts";

describe("sameSpan", () => {
  const christmas = { day: "christmas", first: new Date(2026, 11, 24), last: new Date(2026, 11, 26) } as const;

  it("is the same festive day on the same days, made afresh", () => {
    expect(sameSpan(christmas, { ...christmas, first: new Date(2026, 11, 24), last: new Date(2026, 11, 26) })).toBe(
      true,
    );
    expect(sameSpan(null, null)).toBe(true);
  });

  it("changes when the day or its days do", () => {
    // Christmas's three days from the Eve, after its fortnight's first days: dressed again for the new span.
    expect(sameSpan(christmas, { ...christmas, first: new Date(2026, 11, 18), last: new Date(2026, 11, 31) })).toBe(
      false,
    );
    expect(sameSpan(christmas, { ...christmas, day: "decemberSolstice" })).toBe(false);
    expect(sameSpan(christmas, null)).toBe(false);
    expect(sameSpan(null, christmas)).toBe(false);
  });
});

describe("drawnSize", () => {
  const drawn = (width: number) => ({ firstElementChild: { getBoundingClientRect: () => ({ width }) } });

  it("is the plain mark's size as the page drew it, so the festive one takes its place exactly", () => {
    // frag16.com's theme draws inline icons at 1em: its 30 px logo is 19 px in the 19 px wordmark.
    expect(drawnSize(drawn(19), 30)).toBe(19);
    expect(drawnSize(drawn(23.99999), 24)).toBe(24);
  });

  it("falls back on the given size when nothing is laid out", () => {
    expect(drawnSize(drawn(0), 24)).toBe(24);
    expect(drawnSize({ firstElementChild: null }, 24)).toBe(24);
  });
});
