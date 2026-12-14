// Draws the README's art with sharp: each picture on a stage in its frame over a blurred copy of itself, slideshows as
// animated WebP (a progress bar fills under each picture, then the next one wipes in over it), thumbnails and cards.
import { readFile } from "node:fs/promises";
import sharp, { type OverlayOptions, type Sharp } from "sharp";
import {
  BEVEL,
  BROWSER_BAR,
  CAPTION,
  contain,
  framed,
  framedAspect,
  frameHeight,
  plan,
  SCALE,
  stageSize,
  TITLE_BAR,
} from "./layout";
import type { Card, Focus, Frame, Section } from "./sections";
import { bevelSvg, captionSvg, cardCaptionSvg, chromeSvg, iconSvg, insetLightsSvg } from "./svg";

export type Picture = { data: Buffer; width: number; height: number };

export async function loadPicture(path: string): Promise<Picture> {
  const data = await readFile(path);
  const { width, height } = await sharp(data).metadata();
  if (!width || !height) throw new Error(`${path} has no size.`);
  return { data, width, height };
}

const barShare = (frame: Frame): number =>
  frame.kind === "browser" ? BROWSER_BAR : frame.kind === "window" && !frame.inset ? TITLE_BAR : 0;

type Raw = { data: Buffer; width: number; height: number };

const raw = async (image: Sharp): Promise<Raw> => {
  const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
};

const fromRaw = (image: Raw): Sharp =>
  sharp(image.data, { raw: { width: image.width, height: image.height, channels: 4 } });

/** `picture` in its frame on a stage `width` by `height` pixels, `pad` pixels in from its edges, over a blur of itself. */
export async function stage(picture: Picture, frame: Frame, width: number, height: number, pad: number): Promise<Raw> {
  const share = barShare(frame);
  const box = contain(width, height, framedAspect(picture.width, picture.height, share), pad);
  const { bar, picture: place } = framed(box, share);
  const backdrop = await sharp(picture.data)
    .resize(width, height, { fit: "cover" })
    .blur(12 * SCALE)
    .modulate({ brightness: 0.5, saturation: 0.85 })
    .png()
    .toBuffer();
  const sized = await sharp(picture.data).resize(place.width, place.height, { fit: "fill" }).png().toBuffer();
  const layers: OverlayOptions[] = [];
  if (pad > 0) layers.push({ input: Buffer.from(chromeSvg(width, height, SCALE, frame, box, bar)), top: 0, left: 0 });
  layers.push({ input: sized, top: place.y, left: place.x });
  if (frame.kind === "window" && frame.inset) {
    layers.push({ input: Buffer.from(insetLightsSvg(width, height, place)), top: 0, left: 0 });
  }
  return raw(sharp(backdrop).composite(layers));
}

/** The theme's gold, as the wipe's edge draws it. */
const EDGE = [0xc4, 0xb5, 0x50, 0xff];

/**
 * Stage `b` wiped in over `a`, `amount` (0 to 1) of the way from the left, behind a gold edge. Each frame changes only
 * the band the edge crossed, so the animation stores little more than the next picture.
 */
function wiped(a: Raw, b: Raw, amount: number): Raw {
  const cut = Math.round(a.width * amount);
  const edge = 2 * SCALE;
  const row = a.width * 4;
  const data = Buffer.from(a.data);
  for (let y = 0; y < a.height; y++) {
    const at = y * row;
    b.data.copy(data, at, at, at + cut * 4);
    for (let x = Math.max(0, cut - edge); x < Math.min(a.width, cut); x++) data.set(EDGE, at + x * 4);
  }
  return { data, width: a.width, height: a.height };
}

/** The section's slideshow, `width` README pixels wide, as an animated WebP that loops. */
export async function slideshow(section: Section, width: number, shots: string): Promise<Buffer> {
  const size = stageSize(width, section.stage);
  const px = { width: size.width * SCALE, height: size.height * SCALE };
  const pad = 12 * SCALE;
  const stages = await Promise.all(
    section.slides.map(async (slide) =>
      stage(await loadPicture(`${shots}/${slide.shot}`), slide.frame, px.width, px.height, pad),
    ),
  );
  const frame = { width: width * SCALE, height: frameHeight(width, section.stage) * SCALE };
  const edge = BEVEL * SCALE;
  const background = Buffer.from(bevelSvg(frame.width, frame.height, edge));
  const steps = plan(section.slides.length);
  const frames: Buffer[] = [];
  for (const step of steps) {
    const shown = stages[step.slide]!;
    const next = stages[(step.slide + 1) % stages.length]!;
    const onStage = step.wipe > 0 ? wiped(shown, next, step.wipe) : shown;
    const slide = section.slides[step.caption]!;
    const caption = captionSvg({
      width: px.width,
      height: CAPTION * SCALE,
      scale: SCALE,
      label: slide.label,
      tag: slide.tag,
      text: slide.text,
      color: slide.color,
      count: section.slides.length,
      current: step.caption,
      progress: step.progress,
    });
    frames.push(
      await sharp(background)
        .composite([
          {
            input: onStage.data,
            raw: { width: onStage.width, height: onStage.height, channels: 4 },
            top: edge,
            left: edge,
          },
          { input: Buffer.from(caption), top: edge + px.height, left: edge },
        ])
        .png({ compressionLevel: 1 })
        .toBuffer(),
    );
  }
  return sharp(frames, { join: { animated: true } })
    .webp({ quality: 78, effort: 6, smartSubsample: true, delay: steps.map((step) => step.delay), loop: 0 })
    .toBuffer();
}

/** A thumbnail `width` README pixels wide at `aspect`: the picture filling it, or over a blur of itself where it's narrower or wider. */
export async function thumbnail(path: string, width: number, aspect: number): Promise<Buffer> {
  const px = { width: width * SCALE, height: Math.round(width / aspect) * SCALE };
  const staged = await stage(await loadPicture(path), { kind: "screen" }, px.width, px.height, 0);
  return fromRaw(staged).webp({ quality: 82, effort: 6, smartSubsample: true }).toBuffer();
}

const CARD_CAPTION = 56;

/** The `focus` part of `picture`, shaped `aspect` (width over height). */
export async function cropped(picture: Picture, focus: Focus, aspect: number): Promise<Picture> {
  const left = Math.round(focus.x * picture.width);
  const top = Math.round(focus.y * picture.height);
  const width = Math.min(Math.round(focus.width * picture.width), picture.width - left);
  const height = Math.min(Math.round(width / aspect), picture.height - top);
  const data = await sharp(picture.data).extract({ left, top, width, height }).png().toBuffer();
  return { data, width, height };
}

/**
 * A card: part of a picture of what it leads to, over a caption with its title and an arrow. A card with an icon dims
 * and softens the picture behind it.
 */
export async function card(entry: Card, shots: string): Promise<Buffer> {
  const size = stageSize(entry.width, entry.stage);
  const px = { width: size.width * SCALE, height: size.height * SCALE };
  const edge = BEVEL * SCALE;
  const frame = { width: entry.width * SCALE, height: (2 * BEVEL + size.height + CARD_CAPTION) * SCALE };
  const picture = await cropped(await loadPicture(`${shots}/${entry.shot}`), entry.focus, px.width / px.height);
  let onStage = await stage(picture, { kind: "screen" }, px.width, px.height, 0);
  if (entry.icon) {
    const sign = Buffer.from(iconSvg(px.width, px.height, SCALE, entry.icon));
    onStage = await raw(
      fromRaw(onStage)
        .blur(1.5 * SCALE)
        .modulate({ brightness: 0.55 })
        .composite([{ input: sign, top: 0, left: 0 }]),
    );
  }
  const caption = cardCaptionSvg(px.width, CARD_CAPTION * SCALE, SCALE, entry.kicker, entry.title);
  return sharp(Buffer.from(bevelSvg(frame.width, frame.height, edge)))
    .composite([
      {
        input: onStage.data,
        raw: { width: onStage.width, height: onStage.height, channels: 4 },
        top: edge,
        left: edge,
      },
      { input: Buffer.from(caption), top: edge + px.height, left: edge },
    ])
    .webp({ quality: 85, effort: 6, smartSubsample: true })
    .toBuffer();
}
