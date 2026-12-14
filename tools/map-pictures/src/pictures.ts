// A map's pictures at each size the manifest names (@frag16/protocol/maps): the map seen from above at an angle,
// turned to fill a 16:10 frame, textured and lit, as JPEGs.
import { MAP_PICTURE_SIZES, type MapPictureSize } from "@frag16/protocol/maps";
import { angledCamera, bestYaw } from "./camera";
import { encodeJpeg } from "./jpeg";
import { readLevel } from "./level";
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

/**
 * Textures a stock map puts only on surfaces no player sees, which would cover the picture: de_inferno tops its
 * out-of-bounds blocks, level with the roofs, with a blue wall texture.
 */
export const UNSEEN: Readonly<Record<string, readonly string[]>> = { de_inferno: ["babtech_wall03"] };

export type MapPictures = {
  /** JPEG bytes at each size. */
  pictures: Record<MapPictureSize, Uint8Array>;
  faces: number;
  /** Textures the faces name that neither the map nor its WADs hold; drawn plain grey. */
  missing: string[];
};

/**
 * Renders a map. `wads` are the WADs to search for the textures the map doesn't carry, in order: those its
 * worldspawn names, then the game's own (see cli.ts). Faces with an `unseen` texture are left out.
 */
export function renderMap(bsp: Uint8Array, wads: Iterable<Uint8Array>, unseen: readonly string[] = []): MapPictures {
  const read = readLevel(bsp);
  const level = { ...read, faces: read.faces.filter((face) => !unseen.includes(face.texture)) };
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
