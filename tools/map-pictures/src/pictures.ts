// A map's pictures at each size the manifest names (@frag16/protocol/maps): the map seen from above at an angle,
// turned to fill a 16:10 frame, textured and lit, as JPEGs.
import { MAP_PICTURE_SIZES, type MapPictureSize } from "@frag16/protocol/maps";
import { angledCamera, bestYaw } from "./camera";
import { encodeJpeg } from "./jpeg";
import { type Face, readLevel, unlit } from "./level";
import { rasterize } from "./raster";
import { type Fit, resample, type Rgb } from "./resample";
import { loadTextures } from "./textures";

/** How the pictures look, and how they're stored. */
export const LOOK = {
  /** Degrees below the horizon: low enough to see walls, high enough to see over them. */
  pitch: 35,
  /** The turns tried, in degrees, for the one that best fills the frame. */
  yawStep: 15,
  /** The frame drawn before scaling down, in pixels across: enough to average out texture noise at 1280. */
  renderWidth: 2048,
  /** Where nothing is drawn: the theme's console colour, close to the loading screen's dark field. */
  background: [0x20, 0x25, 0x1c] as Rgb,
  /** The thumbnail shows the whole map; the backdrop fills the screen behind the map's name. */
  fit: { thumb: "contain", backdrop: "cover" } satisfies Record<MapPictureSize, Fit>,
  quality: { thumb: 75, backdrop: 70 } satisfies Record<MapPictureSize, number>,
};

/** What a map's picture leaves out, where the whole map would hide or shrink what a player sees of it. */
export type MapTweaks = {
  /** Textures the map puts only on surfaces no player sees. */
  unseen?: readonly string[];
  /** The heights the play area spans: faces wholly above or below are left out. */
  heights?: readonly [low: number, high: number];
  /** Draw faces no light reaches at their textures' own brightness, for a map whose lightmaps leave rooms black. */
  lightUnlit?: boolean;
};

/**
 * Each map's tweaks. de_inferno tops its out-of-bounds blocks, level with the roofs, with a blue wall texture;
 * zm_gorod_new's shaft runs thousands of units up and down; de_ancient's lightmaps leave its middle hall black;
 * fy_pool_day's hall roof covers the pool.
 */
export const TWEAKS: Readonly<Record<string, MapTweaks>> = {
  de_inferno: { unseen: ["babtech_wall03"] },
  zm_gorod_new: { heights: [-200, 900] },
  de_ancient: { lightUnlit: true },
  fy_pool_day: { heights: [-Infinity, 170] },
};

export type MapPictures = {
  /** JPEG bytes at each size. */
  pictures: Record<MapPictureSize, Uint8Array>;
  faces: number;
  /** Textures the faces name that neither the map nor its WADs hold; drawn plain grey. */
  missing: string[];
};

/**
 * Renders a map. `wads` are the WADs to search for the textures the map doesn't carry, in order: those its
 * worldspawn names, then the game's own (see cli.ts). The map's tweaks say what else to leave out.
 */
export function renderMap(
  bsp: Uint8Array,
  wads: Iterable<Uint8Array>,
  { unseen = [], heights = [-Infinity, Infinity], lightUnlit = false }: MapTweaks = {},
): MapPictures {
  const read = readLevel(bsp);
  const within = (face: Face) => face.points.some((point) => point[2] >= heights[0] && point[2] <= heights[1]);
  const level = {
    ...read,
    faces: read.faces
      .filter((face) => !unseen.includes(face.texture) && within(face))
      .map((face) => (lightUnlit && unlit(face, read.lighting) ? { ...face, light: null } : face)),
  };
  const { textures, missing } = loadTextures(bsp, new Set(level.faces.map((face) => face.texture)), wads);
  const aspect = MAP_PICTURE_SIZES.backdrop.width / MAP_PICTURE_SIZES.backdrop.height;
  // One corner of each face is enough to measure the map's spread, and keeps the turn the previews were approved at.
  const yaw = bestYaw(
    level.faces.flatMap((face) => face.points.slice(0, 1)),
    LOOK.pitch,
    aspect,
    LOOK.yawStep,
  );
  const frame = rasterize(level, textures, angledCamera(yaw, LOOK.pitch), LOOK.renderWidth);
  const picture = (size: MapPictureSize) => {
    const { width, height } = MAP_PICTURE_SIZES[size];
    return encodeJpeg(
      resample(frame, width, height, LOOK.fit[size], LOOK.background),
      width,
      height,
      LOOK.quality[size],
    );
  };
  return { pictures: { thumb: picture("thumb"), backdrop: picture("backdrop") }, faces: level.faces.length, missing };
}
