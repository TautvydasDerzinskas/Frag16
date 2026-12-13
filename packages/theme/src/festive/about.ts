// What each festive day is called and what it is, for the card beside the dressed-up logo and for its accessible
// name. Frag16's pages are in English only, so the words are here rather than in a translation file.
import { BIRTHDAY, formatFestiveSpan, type FestiveDay, type FestiveSpan } from "./days.ts";

export type FestiveAbout = {
  /** The day's own name. */
  name: string;
  /** One sentence on what the day is. */
  about: string;
};

const birthday = new Date(BIRTHDAY.year, BIRTHDAY.month - 1, BIRTHDAY.day).toLocaleDateString("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

export const FESTIVE_ABOUT: Record<FestiveDay, FestiveAbout> = {
  newYear: { name: "New Year", about: "A fresh year, a fresh scoreboard. Happy New Year!" },
  lunarNewYear: {
    name: "Lunar New Year",
    about: "The new year of the lunar calendar, welcomed with red lanterns.",
  },
  valentines: { name: "Valentine's Day", about: "For the ones you love, and the teammates who cover you." },
  holi: { name: "Holi", about: "The Hindu festival of colours, welcoming spring." },
  womensDay: { name: "International Women's Day", about: "Celebrating women everywhere, players included." },
  stPatricks: { name: "St. Patrick's Day", about: "Ireland's day: shamrocks and everything green." },
  marchEquinox: {
    name: "March equinox",
    about: "Day and night nearly the same length the world over: spring begins in the north, autumn in the south.",
  },
  ramadan: { name: "Ramadan and Eid al-Fitr", about: "The month of fasting, and Eid, the feast that ends it." },
  aprilFools: { name: "April Fools' Day", about: "Something's not quite right today…" },
  easter: { name: "Easter", about: "Good Friday to Easter Monday: eggs, bunnies and spring." },
  saltibarsciai: {
    name: "Šaltibarščių diena",
    about: "Vilnius's day of šaltibarščiai, the cold pink beetroot soup.",
  },
  juneSolstice: {
    name: "June solstice",
    about: "The longest day north of the equator, and the shortest south of it.",
  },
  jonines: { name: "Joninės", about: "Lithuanian midsummer: bonfires and the hunt for the fern flower." },
  programmersDay: {
    name: "International Programmers' Day",
    about: "The 256th day of the year, 2⁸, for the people who write code.",
  },
  septemberEquinox: {
    name: "September equinox",
    about: "Day and night nearly the same length the world over: autumn begins in the north, spring in the south.",
  },
  coffee: { name: "International Coffee Day", about: "Fuel for late-night matches and one more round." },
  diwali: { name: "Diwali", about: "The festival of lights: lamps lit for light over darkness." },
  halloween: { name: "Halloween", about: "Pumpkins, costumes and something in the dark corner of the map." },
  muertos: { name: "Día de los Muertos", about: "Mexico's Day of the Dead, remembering loved ones with marigolds." },
  hanukkah: {
    name: "Hanukkah",
    about: "The Jewish festival of lights: one more candle on each of eight nights.",
  },
  birthday: {
    name: "Frag16's birthday",
    about: `Frag16 got its name, its reticle and its first release on ${birthday}.`,
  },
  decemberSolstice: {
    name: "December solstice",
    about: "The longest night north of the equator, and the shortest south of it.",
  },
  christmas: { name: "Christmas", about: "Merry Christmas and happy holidays!" },
};

/** What the card beside the dressed-up mark says, and the mark's accessible name. */
export type FestiveCard = FestiveAbout & {
  /** The mark's name for a screen reader, which reads the card as its description. */
  label: string;
  /** The days it runs, as the reader's language writes them. */
  when: string;
};

/** The card for `span`, its days written for `locale` (the reader's own when left out). */
export function festiveCard(span: FestiveSpan, locale?: string): FestiveCard {
  const { name, about } = FESTIVE_ABOUT[span.day];
  return { label: `Frag16, dressed up for ${name}`, name, about, when: formatFestiveSpan(span, locale) };
}
