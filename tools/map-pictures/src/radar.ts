// A map's radar picture: the map seen straight down with north up, which the HUD's radar moves and turns under the
// players (apps/web overlay/Radar.tsx), and where it lies in the map (@frag16/protocol/radar). Drawn in tiles at twice
// the detail and averaged down, so textures don't sparkle and a big map's frame stays small; toned as
// design/hud-radar-map.html chose (look B); see-through where there is no map. Stored as a JPEG for the colours and a
// PNG for where the map is, which together are a tenth of a PNG with both.
import type { RadarManifest, RadarPlacement } from "@frag16/protocol/radar";
import { angledCamera } from "./camera";
import { encodeJpeg } from "./jpeg";
import type { Level } from "./level";
import { encodePng } from "./png";
import { rasterize } from "./raster";
import type { Rgb } from "./resample";
import type { Texture } from "./textures";

/** How radar pictures are drawn and stored. */
export const RADAR_LOOK = {
  /**
   * Map units a pixel covers. The radar's 168 pixels reach 1,500 units each way; at four screen pixels to the HUD's
   * one (a 5K screen) that is 4.8 units a screen pixel, and a Retina laptop's 2.2 make it about 9: a picture pixel
   * for every screen pixel on the sharpest screens, two to three on most.
   */
  unitsPerPixel: 3,
  /** Pixels drawn across each picture pixel, each way, then averaged. */
  supersample: 2,
  /** Picture pixels a tile is drawn in, each way. */
  tile: 512,
  /** No side longer than this: a map that would be bigger gets more units a pixel. */
  maxSide: 4096,
  /** Map units of nothing around the map. */
  margin: 64,
  /** Look B: the colour turned down by a third (towards grey) and the picture a little darker, so the marks lead. */
  saturation: 0.7,
  brightness: 0.82,
  /** The JPEG's colour where there's no map, under the mask's soft edge: the radar's own dark glass. */
  background: [18, 22, 16] as Rgb,
  quality: 80,
};

export type RadarLook = typeof RADAR_LOOK;

/** What a map's radar picture leaves out, where seeing all of the map from straight above would hide its play area. */
export type RadarTweaks = {
  /** Textures the map puts only on surfaces no player sees. */
  unseen?: readonly string[];
  /** The heights the play area spans: faces wholly above or below are left out. */
  heights?: readonly [low: number, high: number];
};

/**
 * Each map's tweaks. csgo_mirage caps its walls with a texture players never see (nowallshot), and its white roofs,
 * 200 units over the highest floor, hide its streets; de_vertigo's sheet 240 units over its roof, and the hall roof over
 * fy_pool_day's pool, cover their play areas; zm_gorod_new's shaft runs thousands of units up and down. de_inferno's
 * out-of-bounds blocks are topped, level with the roofs, with a blue wall texture. (The map pictures' own tweaks, in
 * pictures.ts, are for a view at an angle.)
 */
export const RADAR_TWEAKS: Readonly<Record<string, RadarTweaks>> = {
  csgo_mirage: { unseen: ["nowallshot"], heights: [-Infinity, 260] },
  de_inferno: { unseen: ["babtech_wall03"] },
  de_vertigo: { heights: [-Infinity, 200] },
  fy_pool_day: { heights: [-Infinity, 170] },
  zm_gorod_new: { heights: [-200, 900] },
};

/** `level` with the faces its tweaks leave out taken away. */
export function tweakedLevel(level: Level, { unseen = [], heights = [-Infinity, Infinity] }: RadarTweaks = {}): Level {
  const within = (face: Level["faces"][number]) =>
    face.points.some((point) => point[2] >= heights[0] && point[2] <= heights[1]);
  return { ...level, faces: level.faces.filter((face) => !unseen.includes(face.texture) && within(face)) };
}

/** The picture around a map that spans `x` and `y` (map units, [min, max]), with the look's margin. */
export function radarPlacement(
  x: readonly [number, number],
  y: readonly [number, number],
  look: RadarLook = RADAR_LOOK,
): RadarPlacement {
  const left = Math.floor(x[0] - look.margin);
  const right = Math.ceil(x[1] + look.margin);
  const bottom = Math.floor(y[0] - look.margin);
  const top = Math.ceil(y[1] + look.margin);
  // Rounded up to hundredths, so the manifest's numbers stay short and no side passes maxSide.
  const fit = Math.ceil((Math.max(right - left, top - bottom) / look.maxSide) * 100) / 100;
  const unitsPerPixel = Math.max(look.unitsPerPixel, fit);
  return {
    left,
    top,
    unitsPerPixel,
    width: Math.ceil((right - left) / unitsPerPixel),
    height: Math.ceil((top - bottom) / unitsPerPixel),
  };
}

/** A radar picture as 8-bit RGBA, the map's own colours (alpha 0 where there's no map), and where it lies. */
export type RadarImage = { placement: RadarPlacement; rgba: Uint8Array };

const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

/** Draws `level` (its faces already chosen: see radarCli) straight down. */
export function drawRadar(
  level: Level,
  textures: ReadonlyMap<string, Texture>,
  look: RadarLook = RADAR_LOOK,
): RadarImage {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const face of level.faces) {
    for (const [x, y] of face.points) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  const placement = radarPlacement([x0, x1], [y0, y1], look);
  const { left, top, unitsPerPixel: upp, width, height } = placement;
  const rgba = new Uint8Array(width * height * 4);
  // Straight down with north up: the view's x is the map's x, its y the map's y turned over (south is down).
  const camera = angledCamera(90, 90);
  const ss = look.supersample;
  for (let ty = 0; ty < height; ty += look.tile) {
    for (let tx = 0; tx < width; tx += look.tile) {
      const tw = Math.min(look.tile, width - tx);
      const th = Math.min(look.tile, height - ty);
      const frame = rasterize(level, textures, camera, tw * ss, [
        left + tx * upp,
        -top + ty * upp,
        left + (tx + tw) * upp,
        -top + (ty + th) * upp,
      ]);
      for (let y = 0; y < th; y++) {
        for (let x = 0; x < tw; x++) {
          let r = 0;
          let g = 0;
          let b = 0;
          let n = 0;
          for (let sy = 0; sy < ss; sy++) {
            const fy = y * ss + sy;
            if (fy >= frame.height) continue;
            for (let sx = 0; sx < ss; sx++) {
              const i = fy * frame.width + x * ss + sx;
              if (!frame.covered[i]) continue;
              r += frame.color[i * 3]!;
              g += frame.color[i * 3 + 1]!;
              b += frame.color[i * 3 + 2]!;
              n++;
            }
          }
          if (!n) continue;
          const o = ((ty + y) * width + tx + x) * 4;
          rgba[o] = byte(r / n);
          rgba[o + 1] = byte(g / n);
          rgba[o + 2] = byte(b / n);
          rgba[o + 3] = byte(n / (ss * ss));
        }
      }
    }
  }
  return { placement, rgba };
}

/** A colour toned to the look: moved towards its own grey by 1 - saturation, then darkened by brightness. */
export function tone([r, g, b]: Rgb, look: Pick<RadarLook, "saturation" | "brightness"> = RADAR_LOOK): Rgb {
  const grey = (r + g + b) / 3;
  const toned = (c: number) => Math.round((c * look.saturation + grey * (1 - look.saturation)) * look.brightness);
  return [toned(r), toned(g), toned(b)];
}

/**
 * The picture's files: a JPEG of the toned colours, with the background wherever there's no map, and a PNG mask whose
 * alpha is how much of each pixel the map covers (soft along its edges). The mask's grey is white throughout.
 */
export function encodeRadar(
  image: RadarImage,
  look: RadarLook = RADAR_LOOK,
): { picture: Uint8Array; mask: Uint8Array } {
  const { width, height } = image.placement;
  const rgb = new Uint8Array(width * height * 3);
  const mask = new Uint8Array(width * height * 2);
  for (let i = 0; i < width * height; i++) {
    const alpha = image.rgba[i * 4 + 3]!;
    const color: Rgb = alpha
      ? tone([image.rgba[i * 4]!, image.rgba[i * 4 + 1]!, image.rgba[i * 4 + 2]!], look)
      : look.background;
    rgb.set(color, i * 3);
    mask[i * 2] = 255;
    mask[i * 2 + 1] = alpha;
  }
  return { picture: encodeJpeg(rgb, width, height, look.quality), mask: encodePng(mask, width, height, 2) };
}

/** The source of packages/protocol/src/radarPlacements.ts: every placement, one map a line, in name order. */
export function radarManifestSource(placements: RadarManifest): string {
  const lines = Object.keys(placements)
    .sort()
    .map((map) => {
      const { left, top, unitsPerPixel, width, height } = placements[map]!;
      // A name that isn't an identifier (de_dust2-night, 2fort) is quoted, as the formatter keeps it.
      const key = /^[A-Za-z_$][\w$]*$/.test(map) ? map : JSON.stringify(map);
      return `  ${key}: { left: ${left}, top: ${top}, unitsPerPixel: ${unitsPerPixel}, width: ${width}, height: ${height} },`;
    });
  return [
    "// Written by tools/map-pictures (npm run map-radar): where each map's radar picture lies. Don't edit it by hand.",
    'import type { RadarManifest } from "./radar";',
    "",
    lines.length
      ? `export const RADAR_PLACEMENTS: RadarManifest = {\n${lines.join("\n")}\n};`
      : "export const RADAR_PLACEMENTS: RadarManifest = {};",
    "",
  ].join("\n");
}
