import { describe, expect, it, vi } from "vitest";
import {
  BIRTHDAY,
  easterSunday,
  FESTIVE_DAYS,
  festiveDayOn,
  festiveSpanOn,
  formatFestiveSpan,
  turningPoint,
} from "./days.ts";

/** The festive day at noon on a day of the local calendar. */
const on = (year: number, month: number, day: number) => festiveDayOn(new Date(year, month - 1, day, 12));
const minutesOff = (date: Date, iso: string) => Math.abs(date.getTime() - Date.parse(iso)) / 60_000;
const noonAfter = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 12);

describe("festiveDayOn", () => {
  it("knows Easter Sunday in years it moves around", () => {
    expect(easterSunday(2025).toDateString()).toBe(new Date(2025, 3, 20).toDateString());
    expect(easterSunday(2026).toDateString()).toBe(new Date(2026, 3, 5).toDateString());
    expect(easterSunday(2027).toDateString()).toBe(new Date(2027, 2, 28).toDateString());
  });

  it("is Easter from Good Friday to Easter Monday", () => {
    expect(on(2027, 3, 25)).toBeNull();
    expect(on(2027, 3, 26)).toBe("easter");
    expect(on(2027, 3, 29)).toBe("easter");
    expect(on(2027, 3, 30)).toBeNull();
  });

  it("is Christmas from 18 December to the year's end, and New Year for its first two days", () => {
    expect(on(2026, 12, 17)).toBeNull();
    expect(on(2026, 12, 18)).toBe("christmas");
    expect(on(2026, 12, 31)).toBe("christmas");
    expect(on(2027, 1, 1)).toBe("newYear");
    expect(on(2027, 1, 2)).toBe("newYear");
    expect(on(2027, 1, 3)).toBeNull();
  });

  it("knows the one-day ones", () => {
    expect(on(2027, 2, 14)).toBe("valentines");
    expect(on(2027, 3, 8)).toBe("womensDay");
    expect(on(2027, 3, 17)).toBe("stPatricks");
    expect(on(2027, 4, 1)).toBe("aprilFools");
    expect(on(2027, 6, 10)).toBe("saltibarsciai");
    expect(on(2027, 10, 1)).toBe("coffee");
  });

  it("keeps Frag16's birthday on 13 December, the day of its name, its reticle and its first release", () => {
    expect(BIRTHDAY).toEqual({ year: 2026, month: 12, day: 13 });
    expect(on(2026, 12, 13)).toBe("birthday");
    expect(on(2027, 12, 13)).toBe("birthday");
    expect(on(2027, 12, 12)).toBeNull();
    expect(on(2027, 12, 14)).toBeNull();
  });

  it("puts Programmers' Day on the 256th day, a day earlier in a leap year", () => {
    expect(on(2027, 9, 13)).toBe("programmersDay");
    expect(on(2027, 9, 12)).toBeNull();
    expect(on(2028, 9, 12)).toBe("programmersDay");
    expect(on(2028, 9, 13)).toBeNull();
  });

  it("is Halloween for the last three days of October, then the Day of the Dead", () => {
    expect(on(2026, 10, 28)).toBeNull();
    expect(on(2026, 10, 29)).toBe("halloween");
    expect(on(2026, 10, 31)).toBe("halloween");
    expect(on(2026, 11, 1)).toBe("muertos");
    expect(on(2026, 11, 2)).toBe("muertos");
    expect(on(2026, 11, 3)).toBeNull();
  });

  it("is Joninės on its eve and its day", () => {
    expect(on(2027, 6, 23)).toBe("jonines");
    expect(on(2027, 6, 24)).toBe("jonines");
    expect(on(2027, 6, 25)).toBeNull();
  });

  it("finds the lunar ones in their tables", () => {
    expect(on(2027, 2, 6)).toBe("lunarNewYear");
    expect(on(2027, 2, 7)).toBe("lunarNewYear");
    expect(on(2027, 3, 21)).toBe("holi");
    expect(on(2027, 3, 22)).toBe("holi");
    expect(on(2026, 11, 8)).toBe("diwali");
    expect(on(2026, 12, 4)).toBe("hanukkah");
    expect(on(2026, 12, 11)).toBe("hanukkah");
    expect(on(2026, 12, 12)).toBeNull();
  });

  it("shows nothing for a looked-up day past its table's last year", () => {
    expect(on(2036, 2, 8)).toBeNull();
  });

  it("marks Ramadan's first day and Eid on either day it may fall", () => {
    expect(on(2027, 2, 8)).toBe("ramadan");
    expect(on(2027, 2, 9)).toBeNull();
    expect(on(2027, 3, 9)).toBe("ramadan");
    expect(on(2027, 3, 10)).toBe("ramadan");
    expect(on(2027, 3, 11)).toBeNull();
  });

  it("puts the equinoxes and solstices within minutes of when they happen", () => {
    expect(minutesOff(turningPoint(2026, "march"), "2026-03-20T14:46Z")).toBeLessThan(15);
    expect(minutesOff(turningPoint(2026, "june"), "2026-06-21T08:24Z")).toBeLessThan(15);
    expect(minutesOff(turningPoint(2026, "september"), "2026-09-23T00:05Z")).toBeLessThan(15);
    expect(minutesOff(turningPoint(2026, "december"), "2026-12-21T20:50Z")).toBeLessThan(15);
  });

  it("shows an equinox or solstice on the reader's own calendar day of it", () => {
    for (const [which, day] of [
      ["june", "juneSolstice"],
      ["september", "septemberEquinox"],
    ] as const) {
      const moment = turningPoint(2027, which);
      expect(festiveDayOn(moment)).toBe(day);
      // Not null: east of UTC, the day after the June solstice can already be Joninės.
      expect(festiveDayOn(noonAfter(moment))).not.toBe(day);
    }
  });

  it("lets a holiday win over a longer or minor one on the same day", () => {
    // Christmas Eve over the first day of Hanukkah 2027, then Hanukkah over the days after Christmas.
    expect(on(2027, 12, 24)).toBe("christmas");
    expect(on(2027, 12, 28)).toBe("hanukkah");
    // Diwali over Halloween; Eid over the March equinox, both on 20 March 2026.
    expect(on(2027, 10, 29)).toBe("diwali");
    expect(on(2026, 3, 20)).toBe("ramadan");
    // The birthday through Hanukkah 2028, which goes on either side of it.
    expect(on(2028, 12, 12)).toBe("hanukkah");
    expect(on(2028, 12, 13)).toBe("birthday");
    expect(on(2028, 12, 14)).toBe("hanukkah");
    // The December solstice through the fortnight around Christmas.
    expect(festiveDayOn(turningPoint(2026, "december"))).toBe("decemberSolstice");
  });

  it("is an ordinary day otherwise", () => {
    expect(on(2026, 10, 14)).toBeNull();
  });

  it("can land on every festive day", () => {
    const seen = new Set<string>();
    for (let date = new Date(2027, 0, 1); date.getFullYear() < 2029; date.setDate(date.getDate() + 1)) {
      const day = festiveDayOn(date);
      if (day) seen.add(day);
    }
    expect([...seen].toSorted()).toEqual([...FESTIVE_DAYS].toSorted());
  });
});

describe("festiveSpanOn", () => {
  const span = (year: number, month: number, day: number) => {
    const found = festiveSpanOn(new Date(year, month - 1, day, 12));
    return found && [found.day, found.first.toDateString(), found.last.toDateString()];
  };
  const d = (year: number, month: number, day: number) => new Date(year, month - 1, day).toDateString();

  it("gives the first and last day of the festive day that won", () => {
    expect(span(2026, 12, 6)).toEqual(["hanukkah", d(2026, 12, 4), d(2026, 12, 11)]);
    expect(span(2027, 6, 10)).toEqual(["saltibarsciai", d(2027, 6, 10), d(2027, 6, 10)]);
    expect(span(2027, 3, 28)).toEqual(["easter", d(2027, 3, 26), d(2027, 3, 29)]);
    expect(span(2028, 12, 14)).toEqual(["hanukkah", d(2028, 12, 12), d(2028, 12, 19)]);
  });

  it("gives Christmas its three days from the Eve, and its fortnight around them", () => {
    expect(span(2026, 12, 25)).toEqual(["christmas", d(2026, 12, 24), d(2026, 12, 26)]);
    expect(span(2026, 12, 19)).toEqual(["christmas", d(2026, 12, 18), d(2026, 12, 31)]);
  });

  it("keeps Ramadan's first day apart from Eid's two", () => {
    expect(span(2027, 2, 8)).toEqual(["ramadan", d(2027, 2, 8), d(2027, 2, 8)]);
    expect(span(2027, 3, 10)).toEqual(["ramadan", d(2027, 3, 9), d(2027, 3, 10)]);
  });

  it("is null on an ordinary day", () => {
    expect(festiveSpanOn(new Date(2026, 9, 14, 12))).toBeNull();
  });

  it("keeps a looked-up day's own days after a move west since the page loaded", async () => {
    try {
      vi.stubEnv("TZ", "Europe/Vilnius");
      vi.resetModules();
      const fresh = await import("./days.ts");
      vi.stubEnv("TZ", "America/New_York");
      const found = fresh.festiveSpanOn(new Date(2026, 11, 6, 12));
      expect([found?.day, found?.first.getDate(), found?.last.getDate()]).toEqual(["hanukkah", 4, 11]);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("formatFestiveSpan", () => {
  const hanukkah = { day: "hanukkah", first: new Date(2026, 11, 4), last: new Date(2026, 11, 11) } as const;

  it("writes a span of days as the reader's language does", () => {
    expect(formatFestiveSpan(hanukkah, "en-GB")).toMatch(/^4\s?–\s?11 December$/);
    expect(formatFestiveSpan(hanukkah, "en-US")).toMatch(/^December 4\s?–\s?11$/);
  });

  it("writes one day once", () => {
    const day = new Date(2027, 5, 10);
    expect(formatFestiveSpan({ day: "saltibarsciai", first: day, last: day }, "en-GB")).toBe("10 June");
  });
});
