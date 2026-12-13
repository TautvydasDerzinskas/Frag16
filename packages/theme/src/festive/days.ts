// The festive days Frag16's logo dresses up for: the days of Thingport's seasonal logo, by the same rules. A date is
// read on the reader's own calendar, in their own time zone, so frag16.com (static files) decides it in the browser,
// at run time, and never at build time. Pure: no clock, no DOM; the caller passes the date.

/** In calendar order. */
export const FESTIVE_DAYS = [
  "newYear",
  "lunarNewYear",
  "valentines",
  "holi",
  "womensDay",
  "stPatricks",
  "marchEquinox",
  "ramadan",
  "aprilFools",
  "easter",
  "saltibarsciai",
  "juneSolstice",
  "jonines",
  "programmersDay",
  "septemberEquinox",
  "coffee",
  "diwali",
  "halloween",
  "muertos",
  "hanukkah",
  "birthday",
  "decemberSolstice",
  "christmas",
] as const;

export type FestiveDay = (typeof FESTIVE_DAYS)[number];

/** A festive day and the days it's on, its first and its last, as midnights on the reader's own calendar. */
export type FestiveSpan = { day: FestiveDay; first: Date; last: Date };

/** Frag16's birthday: it got its name, its reticle and its first release (0.0.1) on 13 December 2026. */
export const BIRTHDAY = { year: 2026, month: 12, day: 13 } as const;

const DAY_MS = 24 * 60 * 60 * 1000;

// Lunar and lunisolar calendars have no simple formula, so their days are looked up. Past a table's last year, that
// day just doesn't show. Ramadan begins with the moon's sighting, so where the reader is it can be a day off.
const LUNAR_NEW_YEAR = [
  "2026-02-17",
  "2027-02-06",
  "2028-01-26",
  "2029-02-13",
  "2030-02-03",
  "2031-01-23",
  "2032-02-11",
  "2033-01-31",
  "2034-02-19",
  "2035-02-08",
];
/** Holika Dahan, the bonfire night; Rangwali Holi, the day of colours, is the next. */
const HOLI = ["2026-03-03", "2027-03-21", "2028-03-10", "2029-02-28", "2030-03-19", "2031-03-08"];
const RAMADAN_START = [
  "2026-02-18",
  "2027-02-08",
  "2028-01-28",
  "2029-01-16",
  "2030-01-05",
  "2030-12-26",
  "2031-12-15",
  "2032-12-04",
  "2033-11-23",
  "2034-11-12",
  "2035-11-01",
];
/** Lakshmi Puja, the main day. */
const DIWALI = ["2026-11-08", "2027-10-29", "2028-10-17", "2029-11-05", "2030-10-26"];
/** The evening the first candle is lit. */
const HANUKKAH = ["2026-12-04", "2027-12-24", "2028-12-12", "2029-12-01", "2030-12-20"];

/** Western (Gregorian) Easter Sunday, by the anonymous Gregorian algorithm, as a local midnight. */
export function easterSunday(year: number): Date {
  const golden = year % 19;
  const century = Math.floor(year / 100);
  const yearOfCentury = year % 100;
  const leapCenturies = Math.floor(century / 4);
  const centuryRest = century % 4;
  const correction = Math.floor((century + 8) / 25);
  const moonCorrection = Math.floor((century - correction + 1) / 3);
  const epact = (19 * golden + century - leapCenturies - moonCorrection + 15) % 30;
  const leapYears = Math.floor(yearOfCentury / 4);
  const yearRest = yearOfCentury % 4;
  const weekday = (32 + 2 * centuryRest + 2 * leapYears - epact - yearRest) % 7;
  const shift = Math.floor((golden + 11 * epact + 22 * weekday) / 451);
  const fromMarch = epact + weekday - 7 * shift + 114;
  return new Date(year, Math.floor(fromMarch / 31) - 1, (fromMarch % 31) + 1);
}

/** The year's four turning points: two equinoxes and two solstices, named by their month. */
export type TurningPoint = "march" | "june" | "september" | "december";

// Meeus, Astronomical Algorithms, chapter 27: each turning point's mean moment for the years 2000 to 3000, as a
// polynomial in millennia from 2000, then the periodic terms that correct it.
const MEAN: Record<TurningPoint, readonly number[]> = {
  march: [2451623.80984, 365242.37404, 0.05169, -0.00411, -0.00057],
  june: [2451716.56767, 365241.62603, 0.00325, 0.00888, -0.0003],
  september: [2451810.21715, 365242.01767, -0.11575, 0.00337, 0.00078],
  december: [2451900.05952, 365242.74049, -0.06223, -0.00823, 0.00032],
};
const PERIODIC: readonly (readonly [number, number, number])[] = [
  [485, 324.96, 1934.136],
  [203, 337.23, 32964.467],
  [199, 342.08, 20.186],
  [182, 27.85, 445267.112],
  [156, 73.14, 45036.886],
  [136, 171.52, 22518.443],
  [77, 222.54, 65928.934],
  [74, 296.72, 3034.906],
  [70, 243.58, 9037.513],
  [58, 119.81, 33718.147],
  [52, 297.17, 150.678],
  [50, 21.02, 2281.226],
  [45, 247.54, 29929.562],
  [44, 325.15, 31555.956],
  [29, 60.93, 4443.417],
  [18, 155.12, 67555.328],
  [17, 288.79, 4562.452],
  [16, 198.04, 62894.029],
  [14, 199.76, 31436.921],
  [12, 95.39, 14577.848],
  [12, 287.11, 31931.756],
  [12, 320.81, 34777.259],
  [9, 227.73, 1222.114],
  [8, 15.45, 16859.074],
];
const RADIANS = Math.PI / 180;

/** The moment of a year's equinox or solstice, to within a few minutes. */
export function turningPoint(year: number, which: TurningPoint): Date {
  const millennia = (year - 2000) / 1000;
  const mean = MEAN[which].reduce((sum, coefficient, power) => sum + coefficient * millennia ** power, 0);
  const centuries = (mean - 2451545) / 36525;
  const w = (35999.373 * centuries - 2.47) * RADIANS;
  const lambda = 1 + 0.0334 * Math.cos(w) + 0.0007 * Math.cos(2 * w);
  const terms = PERIODIC.reduce((sum, [a, b, c]) => sum + a * Math.cos((b + c * centuries) * RADIANS), 0);
  const julianDay = mean + (0.00001 * terms) / lambda;
  // Julian day to Unix time; the minute or so between terrestrial time and UTC doesn't matter here.
  return new Date((julianDay - 2440587.5) * DAY_MS);
}

/** A run of days a festive day is on. `minor` gives way to any other, as the equinoxes and solstices do. */
type Run = { day: FestiveDay; start: Date; days: number; minor?: boolean };

const midnightOf = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

/** The runs that follow a rule, for `year`. Built on each call: see `lookedUp`. */
function byRule(year: number): Run[] {
  const on = (day: FestiveDay, month: number, date: number, days = 1): Run => ({
    day,
    start: new Date(year, month - 1, date),
    days,
  });
  const easter = easterSunday(year);
  const turning = (day: FestiveDay, which: TurningPoint): Run => ({
    day,
    // On the reader's own calendar day of it, wherever they are.
    start: midnightOf(turningPoint(year, which)),
    days: 1,
    minor: true,
  });
  return [
    on("newYear", 1, 1, 2),
    on("valentines", 2, 14),
    on("womensDay", 3, 8),
    on("stPatricks", 3, 17),
    on("aprilFools", 4, 1),
    // Good Friday to Easter Monday.
    { day: "easter", start: new Date(year, easter.getMonth(), easter.getDate() - 2), days: 4 },
    // Vilnius's day of the cold pink soup; its Pink Soup Fest moves around early June.
    on("saltibarsciai", 6, 10),
    // Midsummer: the eve, when the fern flower is looked for, and the day.
    on("jonines", 6, 23, 2),
    // The 256th day (2^8): 13 September, or the 12th in a leap year.
    { day: "programmersDay", start: new Date(year, 0, 256), days: 1 },
    on("coffee", 10, 1),
    on("halloween", 10, 29, 3),
    on("muertos", 11, 1, 2),
    on("birthday", BIRTHDAY.month, BIRTHDAY.day),
    // Christmas Eve to Boxing Day always; the fortnight around them gives way to any other day, even a solstice.
    on("christmas", 12, 24, 3),
    { ...on("christmas", 12, 18, 14), minor: true },
    turning("marchEquinox", "march"),
    turning("juneSolstice", "june"),
    turning("septemberEquinox", "september"),
    turning("decemberSolstice", "december"),
  ];
}

function fromTable(day: FestiveDay, dates: readonly string[], offset: number, days: number): Run[] {
  return dates.map((iso) => {
    const [year = 0, month = 1, date = 1] = iso.split("-").map(Number);
    return { day, start: new Date(year, month - 1, date + offset), days };
  });
}

// Built on each call, as byRule's are: midnights made once would keep the time zone they were made in, and a reader
// who has since moved west would see each day start a day early.
const lookedUp = (): Run[] => [
  ...fromTable("lunarNewYear", LUNAR_NEW_YEAR, 0, 2),
  ...fromTable("holi", HOLI, 0, 2),
  // Ramadan's first day, then Eid al-Fitr on both days it may fall, after 29 or 30 days of fasting.
  ...fromTable("ramadan", RAMADAN_START, 0, 1),
  ...fromTable("ramadan", RAMADAN_START, 29, 2),
  ...fromTable("diwali", DIWALI, 0, 1),
  ...fromTable("hanukkah", HANUKKAH, 0, 8),
];

/** Lower wins: any day beats a minor one, then the shorter run beats the longer. */
const rank = (run: Run) => (run.minor ? 1000 : 0) + run.days;

/**
 * The festive day `date` falls on, by the reader's own calendar day, with the days it's on; null on an ordinary day.
 * Where two overlap, a holiday beats a minor one, then the shorter wins: Diwali shows through Halloween's three days.
 * The days are the winner's own: Christmas's are its three from the Eve, or its fortnight around them.
 */
export function festiveSpanOn(date: Date): FestiveSpan | null {
  const today = midnightOf(date);
  let best: Run | null = null;
  for (const run of [...byRule(today.getFullYear()), ...lookedUp()]) {
    // Rounded: a day that crosses a daylight saving change is an hour short or long.
    const into = Math.round((today.getTime() - run.start.getTime()) / DAY_MS);
    if (into >= 0 && into < run.days && (!best || rank(run) < rank(best))) best = run;
  }
  if (!best) return null;
  const { day, start, days } = best;
  return { day, first: start, last: new Date(start.getFullYear(), start.getMonth(), start.getDate() + days - 1) };
}

/** The festive day `date` falls on; null on an ordinary day. See festiveSpanOn. */
export function festiveDayOn(date: Date): FestiveDay | null {
  return festiveSpanOn(date)?.day ?? null;
}

/** A span's days as a reader of `locale` writes them: "4–11 December", "December 4 – 11", or the one day. */
export function formatFestiveSpan({ first, last }: FestiveSpan, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" }).formatRange(first, last);
}
