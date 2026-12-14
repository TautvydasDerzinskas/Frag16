// Makes the README's art from the site's screenshots and writes its screenshot tables into README.md.
//   npm run readme-art [-- <part>...]
// With parts (docker, server-app, client, cards) it makes only those; with none, all of them. Run it after the site's
// screenshots (apps/site/src/assets/shots) change, then commit the images and README.md.
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { balance } from "./layout";
import { cardPath, cardRow, replaceBlock, slideshowPath, slideshowTable, thumbPath } from "./readme";
import { card, slideshow, thumbnail } from "./render";
import { ART, CARDS, type CardRow, SECTIONS, SHOTS } from "./sections";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const at = (path: string): string => join(root, path);
const kb = (path: string): string => `${Math.round(statSync(at(path)).size / 1024)} KB`;

const wanted = process.argv.slice(2);
const parts = [...SECTIONS.map((section) => section.id), "cards"];
const unknown = wanted.filter((id) => !parts.includes(id));
if (unknown.length) {
  console.error(`No part ${unknown.join(", ")}. Parts: ${parts.join(", ")}.`);
  process.exit(2);
}
const sections = SECTIONS.filter((section) => !wanted.length || wanted.includes(section.id));

for (const folder of ["slides", "thumbs", "cards"]) mkdirSync(at(`${ART}/${folder}`), { recursive: true });

let readme = readFileSync(at("README.md"), "utf8");
for (const section of sections) {
  const size = balance(section.slides.length, section.columns, section.stage, section.thumb);
  for (const slide of section.slides) {
    rmSync(at(thumbPath(section, slide.id)), { force: true });
    writeFileSync(
      at(thumbPath(section, slide.id)),
      await thumbnail(at(`${SHOTS}/${slide.shot}`), size.thumb, section.thumb),
    );
  }
  writeFileSync(at(slideshowPath(section)), await slideshow(section, size.slideshow, at(SHOTS)));
  readme = replaceBlock(readme, section.id, slideshowTable(section, size));
  console.log(
    `${section.id}: slideshow ${size.slideshow} px (${kb(slideshowPath(section))}), thumbnails ${size.thumb} px`,
  );
}
if (!wanted.length || wanted.includes("cards")) {
  for (const entry of CARDS) {
    writeFileSync(at(cardPath(entry.id)), await card(entry, at(SHOTS)));
    console.log(`card ${entry.id}: ${kb(cardPath(entry.id))}`);
  }
  for (const row of ["install", "docker"] satisfies CardRow[]) {
    readme = replaceBlock(readme, `cards-${row}`, cardRow(CARDS.filter((entry) => entry.row === row)));
  }
}
writeFileSync(at("README.md"), readme);
