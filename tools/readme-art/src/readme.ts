// The README's screenshot tables: a slideshow, and beside it a thumbnail of each of its pictures that opens the picture
// on its own. The CLI writes each between its markers in README.md, so the README always matches the art it made.
import type { Balance } from "./layout";
import { ART, type Card, SHOTS, type Section } from "./sections";

export const slideshowPath = (section: Section): string => `${ART}/slides/${section.id}.webp`;
export const thumbPath = (section: Section, id: string): string => `${ART}/thumbs/${section.id}-${id}.webp`;
export const cardPath = (id: string): string => `${ART}/cards/${id}.webp`;

const attr = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The table for `section`: its slideshow `size.slideshow` wide, its thumbnails `size.thumb` wide, `columns` a row. */
export function slideshowTable(section: Section, size: Balance): string {
  const thumbs = section.slides.map((slide, i) => {
    const alt = attr(`${slide.label}${slide.tag ? ` (${slide.tag})` : ""}: ${slide.text}`);
    const link = `<a href="${SHOTS}/${slide.shot}"><img src="${thumbPath(section, slide.id)}" width="${size.thumb}" alt="${alt}"></a>`;
    const endOfRow = (i + 1) % section.columns === 0 && i < section.slides.length - 1;
    return `      ${link}${endOfRow ? "<br>" : ""}`;
  });
  return [
    "<table>",
    "  <tr>",
    `    <td><img src="${slideshowPath(section)}" width="${size.slideshow}" alt="${attr(section.alt)}"></td>`,
    '    <td align="center">',
    ...thumbs,
    "    </td>",
    "  </tr>",
    "</table>",
  ].join("\n");
}

/** A row of cards, centred, each leading where it says. */
export function cardRow(cards: Card[]): string {
  const links = cards.map(
    (card) =>
      `  <a href="${card.href}"><img src="${cardPath(card.id)}" width="${card.width}" alt="${attr(card.alt)}"></a>`,
  );
  return ['<p align="center">', ...links, "</p>"].join("\n");
}

const open = (name: string): string => `<!-- readme-art:${name} -->`;
const close = (name: string): string => `<!-- /readme-art:${name} -->`;

/** `text` with what's between the `name` markers replaced by `content`. Throws when the markers aren't there. */
export function replaceBlock(text: string, name: string, content: string): string {
  const start = text.indexOf(open(name));
  const end = text.indexOf(close(name));
  if (start < 0 || end < start) throw new Error(`README.md has no ${open(name)} … ${close(name)} block.`);
  return `${text.slice(0, start + open(name).length)}\n${content}\n${text.slice(end)}`;
}
