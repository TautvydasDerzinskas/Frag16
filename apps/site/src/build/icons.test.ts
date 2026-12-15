import { readFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { getStaticPaths } from "../pages/[icon].png";
import { faviconIco, iconPng } from "./icons";

const layout = readFileSync(new URL("../layouts/Site.astro", import.meta.url), "utf8");
const manifest: unknown = JSON.parse(readFileSync(new URL("../../public/site.webmanifest", import.meta.url), "utf8"));

describe("site icons", () => {
  it("links to a 48px ICO with a valid embedded PNG", async () => {
    expect(layout).toContain('href="/favicon.ico"');
    const ico = await faviconIco();
    expect([...ico.subarray(0, 8)]).toEqual([0, 0, 1, 0, 1, 0, 48, 48]);
    const png = ico.subarray(ico.readUInt32LE(18));
    expect(png.length).toBe(ico.readUInt32LE(14));
    expect(await sharp(png).metadata()).toMatchObject({ format: "png", width: 48, height: 48 });
  });

  it("advertises the search and touch icons and links to the larger icons through the manifest", () => {
    expect(layout).toMatch(/rel="icon"[^>]+href="\/favicon-96x96\.png"[^>]+sizes="96x96"/);
    expect(layout).toMatch(/rel="apple-touch-icon"[^>]+href="\/apple-touch-icon\.png"[^>]+sizes="180x180"/);
    expect(layout).toContain('href="/site.webmanifest"');
    expect(manifest).toMatchObject({
      icons: [
        { src: "/icon-192x192.png", sizes: "192x192", type: "image/png" },
        { src: "/icon-512x512.png", sizes: "512x512", type: "image/png" },
      ],
    });
  });

  it.each([
    ["favicon-96x96", 96],
    ["apple-touch-icon", 180],
    ["icon-192x192", 192],
    ["icon-512x512", 512],
  ] as const)("builds %s.png at the declared size", async (icon, size) => {
    expect(getStaticPaths()).toContainEqual({ params: { icon }, props: { size } });
    expect(await sharp(await iconPng(size)).metadata()).toMatchObject({ format: "png", width: size, height: size });
  });
});
