// The player's spray. Xash3D sends the server the picture at logos/remapped.png (or .bmp) as the player's decal,
// so the page writes one there before connecting: one of Frag16's sprays (sprays.ts), a Half-Life logo in a colour,
// or the player's own picture. Pure: reading the game's 8-bit logos and colouring them.
import { z } from "zod";
import { frag16Spray } from "./sprays";

/** Half-Life's logos in valve/logos, each 64 by 64 with 256 greys. */
export const SPRAY_LOGOS = [
  "8ball1",
  "alien_hd",
  "andre",
  "atom1",
  "b_axe1",
  "biohzrd",
  "bull2",
  "camp1",
  "chick1",
  "chkr_flg",
  "chuckskull",
  "clover1",
  "cobra1",
  "cow_skll",
  "devl1",
  "dice1",
  "dragon1",
  "eagle1",
  "elephnt1",
  "exclaim1",
  "explo1",
  "flower1",
  "fly1",
  "fox1",
  "gorilla",
  "gun1",
  "heart",
  "hshoe1",
  "kilroy",
  "lambda",
  "leo1",
  "mdvl_dog",
  "no1",
  "paydues1",
  "peace1",
  "peace2",
  "poisen",
  "ribbon",
  "rooster1",
  "skull",
  "smiley",
  "spidey1",
  "splatt",
  "spookcat",
  "stallion2",
  "stop1",
  "target1",
  "tiger1",
  "tiki",
  "toxskull",
  "unicorn1",
  "v_1",
  "valve1",
  "valve2",
  "x",
  "xhamer1",
  "yinyang1",
] as const;
export type SprayLogo = (typeof SPRAY_LOGOS)[number];

/** Half-Life's spray colours (cl_logocolor's choices). */
export const SPRAY_COLOURS = [
  { id: "orange", name: "Orange", rgb: [255, 120, 24] },
  { id: "yellow", name: "Yellow", rgb: [225, 180, 24] },
  { id: "blue", name: "Blue", rgb: [0, 60, 255] },
  { id: "lightblue", name: "Light blue", rgb: [0, 167, 255] },
  { id: "green", name: "Green", rgb: [0, 167, 0] },
  { id: "red", name: "Red", rgb: [255, 43, 0] },
  { id: "brown", name: "Brown", rgb: [123, 73, 0] },
  { id: "lightgrey", name: "Light grey", rgb: [100, 100, 100] },
  { id: "darkgrey", name: "Dark grey", rgb: [36, 36, 36] },
] as const;
export type SprayColour = (typeof SPRAY_COLOURS)[number]["id"];

export const Spray = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("frag16"), art: z.string().refine((id) => frag16Spray(id) !== undefined) }),
  z.object({
    kind: z.literal("logo"),
    logo: z.enum(SPRAY_LOGOS),
    colour: z.enum(SPRAY_COLOURS.map((c) => c.id) as [SprayColour, ...SprayColour[]]),
  }),
  /** The player's own picture, kept beside the setup (it is too big for its JSON). */
  z.object({ kind: z.literal("picture") }),
]);
export type Spray = z.infer<typeof Spray>;

export const DEFAULT_SPRAY: Spray = { kind: "frag16", art: "winged-ak" };

/** Where the engine looks for the spray to send, with cl_logoext png. */
export const SPRAY_FILE = "cstrike/logos/remapped.png";
/**
 * The size Frag16's sprays and the player's pictures are made at (the stock logos are 64). The engine keeps the
 * detail and shows it up to cl_logomaxdim, 96 units, across.
 */
export const SPRAY_SIZE = 128;

/**
 * The file sizes the engine takes a spray at (its HPAK_ENTRY_MIN_SIZE and HPAK_ENTRY_MAX_SIZE): one outside them is
 * left out of the join without a word ("wrong size" in the engine's log).
 */
export const SPRAY_BYTES = { min: 512, max: 256 * 1024 } as const;

export const sprayFits = (bytes: Uint8Array): boolean =>
  bytes.length >= SPRAY_BYTES.min && bytes.length <= SPRAY_BYTES.max;

/** A stock logo's name for people: "8ball1" is "8ball", "peace2" is "peace 2", "alien_hd" is "alien hd". */
export const logoName = (logo: SprayLogo) =>
  logo
    .replace(/_/g, " ")
    .replace(/(\D) ?1$/, "$1")
    .replace(/(\D)(\d+)$/, "$1 $2");

/** The game path of a stock logo (some are .BMP; the content host matches paths without case). */
export const logoPath = (logo: SprayLogo) => `valve/logos/${logo}.bmp`;

export const sprayRgb = (colour: SprayColour): readonly [number, number, number] =>
  SPRAY_COLOURS.find((c) => c.id === colour)!.rgb;

/** A stock logo: its size, and each pixel's grey, top row first. */
export type Logo = { width: number; height: number; grey: Uint8Array };

/**
 * Reads an uncompressed 8-bit BMP, as every stock logo is. Each pixel's palette entry is a grey, which the game
 * uses as how much of the spray's colour shows there: black is bare wall. Undefined for anything else.
 */
export function readLogo(bytes: Uint8Array): Logo | undefined {
  if (bytes.length < 54 || bytes[0] !== 0x42 || bytes[1] !== 0x4d) return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const pixels = view.getUint32(10, true);
  const header = view.getUint32(14, true);
  const width = view.getInt32(18, true);
  const rawHeight = view.getInt32(22, true);
  const bits = view.getUint16(28, true);
  const compression = view.getUint32(30, true);
  const height = Math.abs(rawHeight);
  if (bits !== 8 || compression !== 0 || width <= 0 || width > 256 || height === 0 || height > 256) return undefined;
  const colours = view.getUint32(46, true) || 256;
  const palette = 14 + header;
  const stride = Math.ceil(width / 4) * 4;
  if (palette + colours * 4 > pixels || pixels + stride * height > bytes.length) return undefined;
  const grey = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    // Rows are stored bottom first unless the height is negative.
    const row = pixels + stride * (rawHeight > 0 ? height - 1 - y : y);
    for (let x = 0; x < width; x++) {
      const index = bytes[row + x]!;
      const entry = palette + 4 * Math.min(index, colours - 1);
      // Blue, green, red: the stock palettes are greys, so this is their brightness.
      grey[y * width + x] = Math.round((bytes[entry]! + bytes[entry + 1]! + bytes[entry + 2]!) / 3);
    }
  }
  return { width, height, grey };
}

/** The logo in a colour, as RGBA pixels: the colour everywhere, as opaque as each pixel is bright. */
export function tintLogo(logo: Logo, rgb: readonly [number, number, number]): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(logo.width * logo.height * 4);
  for (let i = 0; i < logo.grey.length; i++) {
    out[i * 4] = rgb[0];
    out[i * 4 + 1] = rgb[1];
    out[i * 4 + 2] = rgb[2];
    out[i * 4 + 3] = logo.grey[i]!;
  }
  return out;
}

/** Where to draw a picture of `width` by `height` in the spray's square: whole, centred, as large as fits. */
export function fitSquare(
  width: number,
  height: number,
  size = SPRAY_SIZE,
): { x: number; y: number; w: number; h: number } {
  const scale = Math.min(size / width, size / height);
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  return { x: Math.floor((size - w) / 2), y: Math.floor((size - h) / 2), w, h };
}
