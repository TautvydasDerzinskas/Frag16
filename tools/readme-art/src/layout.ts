// The sizes and timing of the README's art, free of any image library, so they're unit tested: how wide a slideshow and
// its thumbnails are in GitHub's README column, where a picture sits in its frame, and the slideshow's frames.

/** The README column's width on GitHub, as Thingport's and Frag16's wide images use it. */
export const README_WIDTH = 810;
/** What a table cell takes around its content on GitHub: 13 pixels of padding each side and a 1 pixel border. */
const CELL = 27;
/** Between two images on one line: a space. */
const GAP = 4;
/** Under an image on a line of its own: the line's descent. */
const LINE = 5;

/** The slideshow's bevelled edge, and the caption bar under its stage, in README pixels. */
export const BEVEL = 2;
export const CAPTION = 48;

/** Images are made at twice the size the README shows them, for sharp pictures on high density screens. */
export const SCALE = 2;

/** The slideshow's stage, where each picture sits in its frame, for a slideshow `width` wide. */
export function stageSize(width: number, aspect: number): { width: number; height: number } {
  const stageWidth = width - 2 * BEVEL;
  return { width: stageWidth, height: Math.round(stageWidth / aspect) };
}

/** A slideshow's whole height: its edges, stage and caption. */
export function frameHeight(width: number, aspect: number): number {
  return BEVEL + stageSize(width, aspect).height + CAPTION + BEVEL;
}

/** How tall `count` thumbnails `width` wide stand in `columns`, a space between them and a line break after each row. */
export function thumbsHeight(count: number, columns: number, width: number, aspect: number): number {
  return Math.ceil(count / columns) * (width / aspect + LINE);
}

export type Balance = { slideshow: number; thumb: number };

/**
 * The slideshow's and the thumbnails' widths for a table of two cells, the slideshow and its thumbnails, that fills
 * the README's width with both sides about as tall.
 */
export function balance(count: number, columns: number, stage: number, thumb: number): Balance {
  const rows = Math.ceil(count / columns);
  const content = README_WIDTH - 2 * CELL - 1;
  const gaps = (columns - 1) * GAP;
  // The slideshow takes what the thumbnails leave: w = content - gaps - columns * t. Its height
  // (w - 2 BEVEL) / stage + CAPTION + 2 BEVEL equals the thumbnails' rows * (t / thumb + LINE); solved for t.
  const t =
    ((content - gaps - 2 * BEVEL) / stage + CAPTION + 2 * BEVEL - rows * LINE) / (rows / thumb + columns / stage);
  const width = Math.floor(t);
  return { slideshow: content - gaps - columns * width, thumb: width };
}

export type Box = { x: number; y: number; width: number; height: number };

/** The largest box of `aspect` (width over height) in a `width` by `height` area, less `pad` all round, centred. */
export function contain(width: number, height: number, aspect: number, pad = 0): Box {
  const roomWidth = width - 2 * pad;
  const roomHeight = height - 2 * pad;
  const fitWidth = Math.min(roomWidth, roomHeight * aspect);
  const box = { width: Math.round(fitWidth), height: Math.round(fitWidth / aspect) };
  return { ...box, x: Math.round((width - box.width) / 2), y: Math.round((height - box.height) / 2) };
}

/** A browser's bar, and an app's title bar, as a share of the picture's width: 36 pixels over a 1080 pixel page. */
export const BROWSER_BAR = 36 / 1080;
export const TITLE_BAR = 30 / 1280;

/** The picture's place in its frame: under its bar, `bar` (a share of its width) tall. */
export function framed(box: Box, bar: number): { bar: number; picture: Box } {
  const barHeight = Math.round(box.width * bar);
  return {
    bar: barHeight,
    picture: { x: box.x, y: box.y + barHeight, width: box.width, height: box.height - barHeight },
  };
}

/** The aspect of a picture `width` by `height` under a bar `bar` of its width tall. */
export const framedAspect = (width: number, height: number, bar: number): number => width / (height + width * bar);

/** Ease in and out (cubic), for the wipe from one slide to the next. */
export function ease(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

export type Step = {
  /** The slide on the stage, or leaving it. */
  slide: number;
  /** The caption's slide: the next one from halfway through the wipe to it. */
  caption: number;
  /** How far the caption's progress bar has filled, 0 to 1. */
  progress: number;
  /** Wiping to the next slide: how far, 0 to 1. */
  wipe: number;
  /** Milliseconds on screen. */
  delay: number;
};

export type Timing = {
  /** Milliseconds a slide stays. */
  hold: number;
  /** Steps of its progress bar over that time. */
  ticks: number;
  /** Frames of the wipe to the next slide, and each one's milliseconds. */
  wipeFrames: number;
  wipeDelay: number;
};

export const TIMING: Timing = { hold: 3200, ticks: 8, wipeFrames: 6, wipeDelay: 40 };

/** Every frame of a slideshow of `count` slides: each slide's progress bar filling, then a wipe to the next. */
export function plan(count: number, timing: Timing = TIMING): Step[] {
  const steps: Step[] = [];
  for (let slide = 0; slide < count; slide++) {
    for (let tick = 1; tick <= timing.ticks; tick++) {
      steps.push({ slide, caption: slide, progress: tick / timing.ticks, wipe: 0, delay: timing.hold / timing.ticks });
    }
    const next = (slide + 1) % count;
    if (count < 2) continue;
    for (let frame = 1; frame <= timing.wipeFrames; frame++) {
      const wipe = ease(frame / (timing.wipeFrames + 1));
      const half = wipe >= 0.5;
      steps.push({ slide, caption: half ? next : slide, progress: half ? 0 : 1, wipe, delay: timing.wipeDelay });
    }
  }
  return steps;
}
