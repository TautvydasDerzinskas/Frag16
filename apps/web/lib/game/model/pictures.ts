// Game pictures for our screens: the buy screen's TGAs and portraits drawn from player and weapon models (picture.ts).
// They come from any reader of game files by path: the engine's file system in a match (lib/game/match/attach.ts),
// or the dev content server in the HUD preview. Each file is read and each picture drawn once.
import { decodeTga } from "../match/tga";
import { parseModel, type StudioModel } from "./mdl";
import { drawModel, type Look, type Picture } from "./picture";

/** A model picture: the model's game path, how to pose and frame it, and a weapon model (path) in its hands. */
export type ModelLook = Look & { path: string; held?: string };

export type Pictures = {
  /** A game image (TGA) as a URL for <img>; undefined if the files lack it or it won't decode. */
  image(path: string): Promise<string | undefined>;
  /** A model's picture as a URL for <img>; undefined if the files lack it or it won't draw. */
  model(look: ModelLook): Promise<string | undefined>;
};

/** Reads a game file by its path under the game root ("cstrike/models/…"); undefined if it isn't there. */
export type FileReader = (path: string) => Promise<Uint8Array | undefined>;
/** Turns drawn pixels into a URL for <img>. */
export type Encoder = (picture: Picture) => Promise<string>;

const PLAYER_MODEL = /^[A-Za-z0-9_.-]{1,64}$/;

/** The game path of a player model by the name players wear it under ("sas"), or undefined for a name we won't read. */
export function playerModelPath(name: string): string | undefined {
  return PLAYER_MODEL.test(name) && !name.startsWith(".") ? `cstrike/models/player/${name}/${name}.mdl` : undefined;
}

/** Pictures drawn from `read`, cached per path and look; a failure gives undefined, never an error. */
export function picturesFrom(read: FileReader, encode: Encoder): Pictures {
  const images = new Map<string, Promise<string | undefined>>();
  const models = new Map<string, Promise<StudioModel | undefined>>();
  const drawn = new Map<string, Promise<string | undefined>>();
  const quietly = async <T>(work: () => Promise<T | undefined>): Promise<T | undefined> => {
    try {
      return await work();
    } catch {
      return undefined;
    }
  };
  const loadModel = (path: string) => {
    let model = models.get(path);
    if (!model) {
      model = quietly(async () => {
        const bytes = await read(path);
        return bytes && parseModel(bytes);
      });
      models.set(path, model);
    }
    return model;
  };
  return {
    image(path) {
      let url = images.get(path);
      if (!url) {
        url = quietly(async () => {
          const bytes = await read(path);
          return bytes && encode(decodeTga(bytes));
        });
        images.set(path, url);
      }
      return url;
    },
    model(look) {
      const key = JSON.stringify(look);
      let url = drawn.get(key);
      if (!url) {
        url = quietly(async () => {
          const [model, held] = await Promise.all([loadModel(look.path), look.held ? loadModel(look.held) : undefined]);
          if (!model) return undefined;
          // Let the frame that asked for it paint first: a portrait takes a few milliseconds to draw.
          await new Promise((resolve) => setTimeout(resolve, 0));
          return encode(drawModel(model, look, held));
        });
        drawn.set(key, url);
      }
      return url;
    },
  };
}

/** Encodes pixels as a PNG blob URL, in the browser. */
export const blobUrl: Encoder = async ({ width, height, data }) => {
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
  return URL.createObjectURL(await canvas.convertToBlob({ type: "image/png" }));
};
