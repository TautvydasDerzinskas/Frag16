import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MAP_PICTURES } from "@frag16/protocol/maps";
import { afterEach, describe, expect, it } from "vitest";
import { copyMapPictures } from "./pictures";

const site = join(import.meta.dirname, "../../site/public/maps");
let dir: string;

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("the play page's map pictures", () => {
  it("copies every picture the manifest names, from frag16.com's folder", () => {
    dir = mkdtempSync(join(tmpdir(), "play-pictures-"));
    const count = copyMapPictures(site, join(dir, "maps"));
    expect(count).toBe(Object.keys(MAP_PICTURES).length * 2);
    expect(existsSync(join(dir, "maps", "de_dust2.backdrop.jpg"))).toBe(true);
    expect(readdirSync(join(dir, "maps"))).toHaveLength(count);
  });

  it("stops the build if a picture is missing", () => {
    dir = mkdtempSync(join(tmpdir(), "play-pictures-"));
    mkdirSync(join(dir, "from"));
    writeFileSync(join(dir, "from", "de_dust2.thumb.jpg"), "");
    const pictures = { de_dust2: { thumb: "de_dust2.thumb.jpg", backdrop: "de_dust2.backdrop.jpg" } };
    expect(() => copyMapPictures(join(dir, "from"), join(dir, "to"), pictures)).toThrow(/de_dust2\.backdrop\.jpg/);
  });
});
