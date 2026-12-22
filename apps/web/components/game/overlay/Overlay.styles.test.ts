import { join } from "node:path";
import { compile } from "sass";
import { describe, expect, it } from "vitest";
import { ANNOUNCE_MS } from "../../../lib/game/match/announce";
import { ROUND_END_MS } from "../../../lib/game/match/roundEnd";
import { CHAT_SHOW_MS } from "../../../lib/game/match/chat";
import { NOTICE_SHOW_MS } from "../../../lib/game/match/notices";
import { RADAR_DRIPS, RADAR_GLITTER, RADAR_MOTES, RADAR_SIDE } from "../../../lib/game/match/radar";

describe("in-game overlay styles", () => {
  const root = join(import.meta.dirname, "../../../../..");
  const compiled = (file: string) =>
    compile(join(import.meta.dirname, file), {
      loadPaths: [join(root, "node_modules"), join(root, "packages/theme/scss")],
    }).css;
  const raw = compiled("Overlay.module.scss");
  // Lengths are in the HUD's own pixels, hud(n) in _kit.scss: n times --hud-px, which is 1px at the HUD's designed
  // size. The checks below read them at that size.
  const atSizeOne = (text: string) =>
    text
      .replace(/calc\((-?[\d.]+) \* var\(--hud-px, 1px\)\)/g, "$1px")
      .replace(/(-?[\d.]+) \* var\(--hud-px, 1px\)/g, "$1px");
  const css = atSizeOne(raw);
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selector: selector!.trim(),
    body: body!,
  }));
  const rule = (selector: string) =>
    [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, s]) => s?.trim() === selector)?.[2] ?? "";

  it("keeps the two scoreboard teams side by side even when the stats move under the name", () => {
    const teams = rules.filter(({ selector }) => selector === ".teams");
    expect(
      teams
        .filter(({ body }) => body.includes("grid-template-columns"))
        .map(({ body }) => body.match(/grid-template-columns: ([^;]+)/)?.[1]),
    ).toEqual(["repeat(2, minmax(0, 1fr))"]);
    expect(rule(".playerName")).toContain("text-overflow: ellipsis");
    expect(rule(".table td:first-child")).toMatch(/grid-column: 1\s*\/\s*-1/);
  });

  it("leaves the game visible between War3FT skill rows and fades each row independently", () => {
    const war3 = atSizeOne(compiled("War3.module.scss"));
    const picker = war3.match(/\.skillPicker\s*\{([^}]*)\}/)?.[1];
    expect(picker).toContain("gap: 3px");
    expect(picker).not.toMatch(/^\s*(?:background|border)[\w-]*:/m);
    expect(war3).toMatch(/\.skillPicker > button\s*\{[^}]*background-image: linear-gradient\([^;]*transparent\)/);
  });

  it("keeps the money clear of the 60-unit ammunition stripe and its bottom inset", () => {
    const vitals = atSizeOne(compiled("Vitals.module.scss"));
    expect(vitals).toContain("inset-block-end: 16px");
    expect(vitals).toContain("block-size: 60px");
    expect(vitals).toMatch(/rgb[a]?\(8[, ]+14[, ]+18[, /]+(?:0.3|30%)\)/);
    const bottom = rule(".wallet").match(/inset-block-end:\s*(?:clamp\()?(\d+)px/);
    expect(bottom, ".wallet inset-block-end").not.toBeNull();
    expect(Number(bottom![1])).toBeGreaterThanOrEqual(16 + 60);
    // GunGame's level card takes the money's place.
    const card = atSizeOne(compiled("ModeHud.module.scss")).match(/\.levelCard\s*\{[^}]*inset-block-end:\s*([^;]+);/);
    expect(card?.[1], ".levelCard inset-block-end").toBe(rule(".wallet").match(/inset-block-end:\s*([^;]+);/)?.[1]);
  });

  it("never gives the buy screen a scrollbar", () => {
    // It fits the window instead: a scrolling buy screen hides items and slows buying down.
    const buy = rules.filter((r) => /\.(buy|buyCats|buyItems|bigTiles|bigTile|cat)\b/.test(r.selector));
    expect(buy.map((r) => r.selector)).toContain(".buyCats,\n  .buyItems");
    for (const r of buy) expect(r.body, r.selector).not.toMatch(/overflow(-[xy]|-block|-inline)?\s*:\s*(auto|scroll)/);
  });

  it("puts Zombie Plague's banner under its meter, and its feed clear of both in a narrow game", () => {
    const top = (body: string) => Number(body.match(/inset-block-start:\s*(\d+)px/)?.[1]);
    // The meter's two rows: 5px and 6px of padding, a 20px row, a 4px gap and a 17px row.
    expect(top(rule(".banner"))).toBeGreaterThanOrEqual(52);
    const narrow = css.match(/@container \(max-width: 760px\)\s*\{([\s\S]*?)\n  \}/)?.[1] ?? "";
    const feed = narrow.match(/\.feed\s*\{([^}]*)\}/)?.[1] ?? "";
    // The banner: its top, 10px of padding each side, a 22px title and a 17px line.
    expect(top(feed), ".feed in a narrow game").toBeGreaterThanOrEqual(top(rule(".banner")) + 66);
    for (const part of [".zombieVitals", ".tag", ".healthBar"])
      expect(rule(part), part).not.toMatch(/position:\s*absolute/);
  });

  it("defines each selector once outside media and container queries", () => {
    // The zombie meter's .side once took the team picker's look: CSS Modules share one name space per file.
    let flat = css;
    for (let at = flat.search(/@(media|container)\b/); at !== -1; at = flat.search(/@(media|container)\b/)) {
      let depth = 0;
      let end = flat.indexOf("{", at);
      for (; end < flat.length; end++) {
        if (flat[end] === "{") depth++;
        else if (flat[end] === "}" && --depth === 0) break;
      }
      flat = flat.slice(0, at) + flat.slice(end + 1);
    }
    const selectors = [...flat.matchAll(/([^{}]+)\{[^{}]*\}/g)]
      .map(([, s]) => s!.trim())
      .filter((s) => !s.startsWith("@") && !/^(from|to|\d+%)$/.test(s));
    const twice = selectors.filter((s, i) => selectors.indexOf(s) !== i);
    expect(twice).toEqual([]);
  });

  it("stacks the bottom-left HUD so the status line, flags and health can't overlap", () => {
    // War3FT's race and XP line sat under our health when each part had its own fixed spot.
    expect(rule(".corner")).toMatch(/flex-direction:\s*column/);
    for (const part of [".status", ".war3", ".flags", ".vitals"])
      expect(rule(part), part).not.toMatch(/position:\s*absolute/);
  });

  it("burns the bomb's fuse across the whole top edge from both ends, moving only a transform", () => {
    expect(rule(".fuse")).toMatch(/inset-block-start:\s*0/);
    expect(rule(".fuse")).toMatch(/inset-inline:\s*0/);
    // Seen against a bright sky: thick enough, on a dark track.
    expect(Number(rule(".fuse").match(/block-size:\s*(\d+)px/)?.[1])).toBeGreaterThanOrEqual(4);
    expect(rule(".fuse")).toMatch(/background:\s*rgba?\(0,? 0,? 0/);
    expect(rule(".fuse i")).toMatch(/transform-origin:\s*center/);
    expect(rule(".fuse i")).toMatch(/animation:\s*burn var\(--burn\) linear forwards/);
    const burn = css.match(/@keyframes burn\s*\{([\s\S]*?)\n  \}/)?.[1] ?? "";
    expect(burn).toMatch(/from\s*\{\s*transform:\s*scaleX\(var\(--from\)\)/);
    expect(burn).toMatch(/to\s*\{\s*transform:\s*scaleX\(0\)/);
    expect(rule(".fuseUrgent")).toMatch(/--fuse:\s*var\(--bad\)/);
  });

  it("puts the keypad just under the crosshair, filling its line with a transform only", () => {
    const keypad = atSizeOne(compiled("Keypad.module.scss"));
    const of = (selector: string) =>
      [...keypad.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, s]) => s?.trim() === selector)?.[2] ?? "";
    expect(of(".keypad")).toMatch(/inset-block-start:\s*calc\(50% \+ 38px\)/);
    expect(of(".keypad")).toMatch(/translate:\s*-50% 0/);
    expect(of(".line i")).toMatch(/animation:\s*keypad-fill var\(--fill-ms\) linear forwards/);
    const fill = keypad.match(/@keyframes keypad-fill\s*\{([\s\S]*?)\n  \}/)?.[1] ?? "";
    expect(fill).toMatch(/from\s*\{\s*transform:\s*scaleX\(var\(--fill-from\)\)/);
    expect(fill).toMatch(/to\s*\{\s*transform:\s*scaleX\(1\)/);
    // Green while arming, blue while defusing.
    expect(of(".keypad")).toMatch(/--keypad-tone:\s*#9fd66a/);
    expect(of(".defuse")).toMatch(/--keypad-tone:\s*var\(--team-ct\)/);
    // A stopped keypad fades and its line stays where it stopped.
    expect(of(".stopped")).toMatch(/opacity:\s*0/);
    expect(of(".stopped .line i")).toMatch(/animation-play-state:\s*paused/);
  });

  it("labels whom the dead watch at the bottom centre, clear of the game's chat in the bottom-left corner", () => {
    expect(rule(".watching")).toMatch(/position:\s*absolute/);
    expect(rule(".watching")).toMatch(/inset-inline-start:\s*50%/);
    expect(rule(".watching")).toMatch(/transform:\s*translateX\(-50%\)/);
    expect(rule(".watching")).toMatch(/inset-block-end:\s*22px/);
    expect(rule(".watching")).toMatch(/white-space:\s*nowrap/);
  });

  it("puts the vote kick button above the spectator bar, taking clicks, with its icon at its own size", () => {
    // Above, not beside: a wider bar ran into War3FT's panel in the bottom-left corner.
    expect(rule(".voteKick")).toMatch(/position:\s*absolute/);
    expect(rule(".voteKick")).toMatch(/inset-block-end:\s*calc\(100% \+ 8px\)/);
    // The overlay lets clicks through to the game; a button in it takes them back.
    expect(rule(".overlay")).toMatch(/pointer-events:\s*none/);
    expect(rule(".voteKick")).toMatch(/pointer-events:\s*auto/);
    // The page's svg rule would draw it 1em across, as small as the text.
    expect(rule(".voteKick svg")).toMatch(/inline-size:\s*16px/);
    expect(rule(".voteKickReady:focus-visible")).toMatch(/outline:\s*2px solid/);
  });

  it("keeps the admin menu hint still in the bottom-right corner, taking clicks, and above the bar on small screens", () => {
    const hint = atSizeOne(compiled("AdminHint.module.scss"));
    const of = (selector: string) =>
      [...hint.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, s]) => s?.trim() === selector).map(([, , body]) => body!);
    const [card, ...raised] = of(".hint");
    expect(card).toMatch(/inset-inline-end:\s*22px/);
    expect(card).toMatch(/inset-block-end:\s*22px/);
    expect(card).toMatch(/pointer-events:\s*auto/);
    expect(of(".hint:focus-visible")[0]).toMatch(/outline:\s*2px solid/);
    // The page's svg rule would draw the shield 1em across.
    expect(of(".hint svg")[0]).toMatch(/inline-size:\s*26px/);
    expect(hint).not.toMatch(/backdrop-filter|animation|transition/);
    // Clear of the spectator bar, then of the bar's second line and Vote kick.
    const ends = raised.map((body) => Number(body.match(/inset-block-end:\s*(\d+)px/)?.[1]));
    expect(ends).toHaveLength(2);
    expect(ends[0]).toBeGreaterThan(22);
    expect(ends[1]).toBeGreaterThan(ends[0]!);
  });

  it("sizes War3FT's XP ring to the whole emblem", () => {
    // It once drew 12px across in the emblem's corner: insets don't size an absolutely placed SVG.
    expect(rule(".ringTrack")).toMatch(/inline-size:\s*100%/);
    expect(rule(".ringTrack")).toMatch(/block-size:\s*100%/);
  });

  it("draws the radar and the FPS counter with no blur behind, its marks hidden until placed", () => {
    // A blur behind anything over the game is worked out again with every frame the game draws.
    const corner = rules.filter((r) => /\.(topLeft|radar|fps)\w*/.test(r.selector));
    expect(corner.length).toBeGreaterThan(5);
    for (const r of corner) expect(r.body, r.selector).not.toMatch(/backdrop-filter/);
    // Until Radar.tsx's frame loop moves a mark, it would sit in the radar's corner.
    const unplaced = rules.find((r) => r.selector.includes(".radarMate:not([data-level])"));
    expect(unplaced?.selector).toContain(".radarBomb:not([data-level])");
    expect(unplaced?.body).toMatch(/visibility:\s*hidden/);
    // The planted bomb blinks only for players who allow motion.
    const motion = css.match(/@media \(prefers-reduced-motion: no-preference\)\s*\{([\s\S]*?)\n  \}\n/)?.[1] ?? "";
    expect(motion).toMatch(/\.radarBomb\[data-planted\]\s*\{\s*animation:\s*radar-blink/);
    expect(rule(".radarBomb[data-planted]")).not.toMatch(/animation/);
  });

  it("draws the radar at the size its maths is for, smaller on a short picture, its map fading in only with motion", () => {
    for (const side of ["inline-size", "block-size"]) {
      expect(rule(".radar"), side).toMatch(new RegExp(`${side}:\\s*min\\(${RADAR_SIDE}px,\\s*30cqh\\)`));
    }
    expect(rule(".radarMap")).toMatch(/opacity:\s*0/);
    expect(rule(".radarMap")).not.toMatch(/transition/);
    const motion = css.match(/@media \(prefers-reduced-motion: no-preference\)\s*\{([\s\S]*?)\n  \}\n/)?.[1] ?? "";
    expect(motion).toMatch(/\.radarMap\s*\{\s*transition:\s*opacity/);
  });

  it("moves the radar's extras only for players who allow motion: the bomb zone's pulse, the blast's bloom and jolt", () => {
    const motion = css.match(/@media \(prefers-reduced-motion: no-preference\)\s*\{([\s\S]*?)\n  \}\n/)?.[1] ?? "";
    const outside = css.replace(motion, "");
    for (const [part, name] of [
      [".radar[data-zone]::after", "radar-zone"],
      [".radarPlant", "pulse"],
      [".radar[data-jolt]", "radar-jolt"],
      [".radarBloom", "radar-bloom"],
      [".radarEmbers i", "radar-ember"],
    ] as const) {
      const selector = part.replace(/[.[\]]/g, "\\$&");
      expect(motion, part).toMatch(new RegExp(`${selector}\\s*\\{\\s*animation:\\s*${name}`));
      expect(outside, part).not.toMatch(new RegExp(`${selector}\\s*\\{[^}]*animation`));
    }
    // Without motion the bloom and its embers never show; the heat and the scorch stay, still.
    expect(rule(".radarBloom")).toMatch(/opacity:\s*0/);
    expect(rule(".radarEmbers i")).toMatch(/opacity:\s*0/);
    expect(rule(".radarHeat")).not.toMatch(/opacity/);
  });

  it("moves Zombie Plague's radar only for players who allow motion, its glitter still and showing without", () => {
    const motion = css.match(/@media \(prefers-reduced-motion: no-preference\)\s*\{([\s\S]*?)\n  \}\n/)?.[1] ?? "";
    const outside = css.replace(motion, "");
    for (const [part, name] of [
      [".radarWarm", "radar-flicker"],
      [".radarScan", "radar-scan"],
      [".radarGlitter i", "radar-twinkle"],
      [".radarMotes i", "radar-rise"],
      [".radarDrips i::before,\n    .radarDrips i::after", "radar-ooze"],
      [".radarBeat", "radar-beat"],
    ] as const) {
      const selector = part.replace(/[.[\]]/g, "\\$&");
      expect(motion, part).toMatch(new RegExp(`${selector}\\s*\\{\\s*animation:\\s*${name}`));
      expect(outside, part).not.toMatch(new RegExp(`${selector}\\s*\\{[^}]*animation`));
    }
    // Without motion the glitter and motes stand still at about half strength, rather than never showing.
    expect(rule(".radarGlitter i,\n  .radarMotes i")).toMatch(/opacity:\s*0\.55/);
    // The torch's light blends with the radar alone, not with the game under the HUD.
    expect(rule(".radar[data-look=torch]")).toMatch(/isolation:\s*isolate/);
  });

  it("places every spark, mote and drip Radar.tsx draws, and no more", () => {
    for (const [list, count] of [
      [".radarGlitter i", RADAR_GLITTER],
      [".radarMotes i", RADAR_MOTES],
      [".radarDrips i", RADAR_DRIPS],
    ] as const) {
      expect(rule(`${list}:nth-child(${count})`), list).toMatch(/--x:/);
      expect(rule(`${list}:nth-child(${count + 1})`), list).toBe("");
    }
  });

  it("switches the radar's TV on and spins its reels only with motion, landed and still without", () => {
    const tv = atSizeOne(compiled("RadarTv.module.scss"));
    const motion = tv.match(/@media \(prefers-reduced-motion: no-preference\)\s*\{([\s\S]*?)\n  \}\n/)?.[1] ?? "";
    expect(motion).toMatch(/\.screen\s*\{\s*animation:\s*tv-on/);
    expect(motion).toMatch(/\.roll\[data-spin\]\s*\{\s*animation:\s*tv-reel/);
    expect(motion).toMatch(/\.ticker span\s*\{[^}]*animation:\s*tv-ticker/);
    const outside = tv.replace(motion, "");
    expect(outside).not.toMatch(/animation/);
    // Landed: the strip's last symbol of ten in the window.
    expect(outside).toMatch(/\.roll\s*\{[^}]*transform:\s*translateY\(-90%\)/);
  });

  it("puts no blur behind the HUD that shows while the game is played", () => {
    // The kill feed and the notices show in fights, where a blur worked out again for every frame cost the most.
    for (const selector of [".feed li", ".noticePill", ".banner", ".award", ".fps"]) {
      expect(rule(selector), selector).toMatch(/background:/);
      expect(rule(selector), selector).not.toMatch(/backdrop-filter/);
    }
    // The menus keep their glass.
    expect(rule(".glass")).toMatch(/backdrop-filter:\s*blur/);
  });

  it("keeps the plant-zone lamp lit and only blinks it when motion is allowed", () => {
    const lamp = ".bombZone .bombIcon::after";
    expect(rule(lamp)).toContain("radial-gradient");
    expect(rule(lamp)).not.toContain("animation");
    const motion = css.match(/@media \(prefers-reduced-motion: no-preference\)\s*\{([\s\S]*?)\n  \}\n/)?.[1] ?? "";
    expect(motion).toMatch(/\.bombZone \.bombIcon::after\s*\{\s*animation:\s*plant-lamp/);
    expect(css.match(/animation:\s*plant-lamp/g)).toHaveLength(1);
  });

  it("beats the bomb clock only for players who allow motion", () => {
    const motion = css.match(/@media \(prefers-reduced-motion: no-preference\)\s*\{([\s\S]*?)\n  \}\n/)?.[1] ?? "";
    expect(motion).toMatch(/\.beat\s*\{\s*animation:\s*beat/);
    // …and nowhere else.
    expect(css.match(/\.beat\s*\{/g)).toHaveLength(1);
  });

  it("fades a chat line out just as Chat.tsx drops it, and only with motion", () => {
    const motion = css.slice(css.indexOf("@media (prefers-reduced-motion: no-preference)"));
    const fade = motion.match(/chat-out\s+([\d.]+)s\s+ease-in\s+([\d.]+)s/);
    expect(fade, "chat-out in the motion block").not.toBeNull();
    expect((Number(fade![1]) + Number(fade![2])) * 1000).toBeCloseTo(CHAT_SHOW_MS);
    expect(rule(".chatLine")).not.toMatch(/animation/);
    // While the chat box is open, the old lines stay up (Chat.tsx), so they slide in and never fade.
    const open = motion.match(/\.chatOpen \.chatLine\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(open).toMatch(/animation:\s*chat-in/);
    expect(open).not.toMatch(/chat-out/);
  });

  it("fades a notice out just as it ends, shakes the money only with motion, and shows buying's notices above the crosshair", () => {
    const motion = css.slice(css.indexOf("@media (prefers-reduced-motion: no-preference)"));
    const fade = motion.match(/notice-out\s+([\d.]+)s\s+ease-in\s+([\d.]+)s/);
    expect(fade, "notice-out in the motion block").not.toBeNull();
    expect((Number(fade![1]) + Number(fade![2])) * 1000).toBeCloseTo(NOTICE_SHOW_MS);
    expect(rule(".noticePill")).not.toMatch(/animation/);
    expect(rule(".broke")).not.toMatch(/animation/);
    expect(motion).toMatch(/\.broke\s*\{\s*animation:\s*wallet-shake/);
    // Buying and the weapon just above the crosshair, the rest just under it, as far either side of it, centred.
    expect(rule(".noticeAbove")).toMatch(/inset-block-end:\s*calc\(50% \+ 44px\)/);
    expect(rule(".noticeUnder")).toMatch(/inset-block-start:\s*calc\(50% \+ 44px\)/);
    for (const spot of [".noticeAbove", ".noticeUnder"]) {
      expect(rule(spot), spot).toMatch(/inset-inline:\s*0/);
      expect(rule(spot), spot).toMatch(/justify-items:\s*center/);
    }
    // Nothing of the corner's spot is left over the money.
    expect(rule(".noticeSide")).toBe("");
  });

  it("keeps the announcements under the clock: nothing over the score strip, and blood fading out short of it", () => {
    const px = (body: string, prop: string) => Number(body.match(new RegExp(`${prop}:\\s*(-?\\d+)px`))?.[1]);
    // The strip: a 2px border, 4px of padding each side and a 16px line, about 30px.
    const top = px(rule(".band"), "inset-block-start");
    const clip = rule(".band").match(/clip-path:\s*inset\((-?\d+)(?:px)? 0 -(\d+)px 0\)/);
    expect(clip, ".band clip-path").not.toBeNull();
    expect(top + Number(clip![1])).toBeGreaterThanOrEqual(30);
    // The splatter is centred on its stack: clear where the clip starts, so no ruled line shows across it. The stack
    // draws at the announcement's size (its own --hud-px), the band's gap above it at the HUD's (--hud-base).
    const middle = px(rule(".announceStack"), "min-block-size") / 2;
    const fade = rule(".splat").match(
      /mask-image:\s*linear-gradient\(to bottom, transparent calc\(50% - (\d+)px - calc\((\d+) \* var\(--hud-base, 1px\)\)\), #000 calc\(50% - (\d+)px - calc\((\d+) \* var\(--hud-base, 1px\)\)\)\)/,
    );
    expect(fade, ".splat mask-image").not.toBeNull();
    expect(Number(fade![1])).toBe(middle);
    expect(Number(fade![2])).toBe(-Number(clip![1]));
    expect(Number(fade![3])).toBeLessThan(Number(fade![1]));
    expect(Number(fade![4])).toBe(-Number(clip![1]));
  });

  it("draws the announcements twice the HUD's size, smaller only where the widest wouldn't clear the kill feed", () => {
    const size = rule(".announce").match(
      /--hud-px:\s*clamp\(\s*var\(--hud-base\),\s*calc\(\(100cqw - (\d+) \* var\(--hud-base\)\) \/ (\d+)\),\s*calc\((\d+) \* var\(--hud-base\)\)\s*\)/,
    );
    expect(size, ".announce --hud-px").not.toBeNull();
    const [clear, widest, most] = size!.slice(1).map(Number) as [number, number, number];
    expect(most).toBe(2);
    // Never wider than the widest it was sized for: a longer line wraps.
    expect(rule(".announce")).toMatch(new RegExp(`max-inline-size:\\s*${widest}px`));
    expect(rule(".announceLine")).not.toMatch(/nowrap/);
    // Its pixel at a picture's width and the HUD's size there, as the browser works the clamp out.
    const pixel = (width: number, hud: number) => Math.min(2 * hud, Math.max(hud, (width - clear * hud) / widest));
    for (const [width, hud] of [
      [1280, 1],
      [1920, 1.5],
      [2560, 2],
      [3840, 3],
    ] as const) {
      // 720p and up: twice the size, with the kill feed's widest row (cut names, a rifle, a headshot) clear each side.
      expect(pixel(width, hud), `${width} wide`).toBe(2 * hud);
      expect((width - widest * pixel(width, hud)) / 2, `${width} wide`).toBeGreaterThanOrEqual((clear / 2) * hud);
    }
    // A phone's picture: smaller, down to the HUD's own size, and still on the screen.
    expect(pixel(844, 1)).toBe(1);
    expect(widest).toBeLessThanOrEqual(844 - 2 * 12);
    expect(rule(".plate")).toMatch(/max-inline-size:\s*110px/);
    expect(rule(".plate")).toContain("text-overflow: ellipsis");
    const inset = Number(rule(".feed").match(/inset-inline-end:\s*(\d+)px/)?.[1]);
    expect(rule(".band:has(.announce) ~ .feed li")).toContain(
      `min(${clear / 2 - inset}px, 50cqw - ${widest / 2 + inset}px)`,
    );
  });

  it("shares the kill row between both names, including a clan tag like [LEGEND] S L 1 M", () => {
    const row = rule(".feed li");
    expect(row).toContain("grid-auto-flow: column");
    expect(rule(".feedName")).not.toContain("max-inline-size");
    expect(rule(".feedName")).toContain("text-overflow: ellipsis");
    // Two 150px names, a rifle, a headshot, three gaps and the row's padding.
    const limit = Number(row.match(/max-inline-size:\s*min\((\d+)px, 100cqw - \d+px\)/)?.[1]);
    expect(limit).toBeGreaterThanOrEqual(2 * 150 + 64 + 18 + 3 * 8 + 20);
  });

  it("sizes everything in the HUD's own pixels, so it all grows with the game picture", () => {
    // --hud-size comes from the overlay's size (useHudSize); the rest is hud(n), and only the queries on the picture's
    // own size are in plain pixels.
    expect(rule(".overlay")).toMatch(/--hud-px:\s*calc\(var\(--hud-size, 1\) \* 1px\)/);
    expect(rule(".overlay")).toMatch(/--hud-base:\s*var\(--hud-px\)/);
    for (const file of [
      "Overlay.module.scss",
      "AdminBar.module.scss",
      "AdminHint.module.scss",
      "ModeHud.module.scss",
      "Loadout.module.scss",
      "Inventory.module.scss",
      "Vitals.module.scss",
      "GunGameBoard.module.scss",
      "CsdmBoard.module.scss",
      "RadarTv.module.scss",
      "Keypad.module.scss",
      "War3.module.scss",
    ]) {
      const bare = compiled(file)
        .replace(/var\(--hud-(?:px|base), 1px\)/g, "")
        .replace("--hud-px: calc(var(--hud-size, 1) * 1px)", "")
        .split("\n")
        .filter((line) => !/^\s*@(container|media)\b/.test(line) && /\d(?:px|pt)\b/.test(line));
      expect(bare, file).toEqual([]);
    }
  });

  it("leaves room for a slanted or clipped word's last letter, so a closing \"!\" isn't cut", () => {
    for (const word of [".announceWord", ".announceSteel", ".vs"]) {
      const end = rule(word).match(/padding-inline:\s*[\d.]+em\s+([\d.]+)em/);
      expect(end, `${word} padding-inline`).not.toBeNull();
      expect(Number(end![1]), word).toBeGreaterThanOrEqual(0.12);
    }
  });

  it("fades an announcement out just as Announcer.tsx drops it, and only with motion", () => {
    const motion = css.slice(css.indexOf("@media (prefers-reduced-motion: no-preference)"));
    const out = motion.match(/announce-out\s+([\d.]+)s\s+ease-in\s+([\d.]+)s/);
    expect(out, "announce-out in the motion block").not.toBeNull();
    expect((Number(out![1]) + Number(out![2])) * 1000).toBeCloseTo(ANNOUNCE_MS);
    for (const part of [".announce", ".announceWord", ".splat"]) expect(rule(part), part).not.toMatch(/animation/);
  });

  it("fades the round's end out just as RoundEnd.tsx drops it, and only with motion", () => {
    const motion = css.slice(css.indexOf("@media (prefers-reduced-motion: no-preference)"));
    const out = motion.match(/\.roundEnd\s*\{[^}]*announce-out\s+([\d.]+)s\s+ease-in\s+([\d.]+)s/);
    expect(out, ".roundEnd announce-out in the motion block").not.toBeNull();
    expect((Number(out![1]) + Number(out![2])) * 1000).toBeCloseTo(ROUND_END_MS);
    for (const part of [".roundEnd", ".roundWon", ".awards", ".bombPlantedIcon"])
      expect(rule(part), part).not.toMatch(/animation/);
    // The award icons' SVGs are sized here: the theme's svg rule would shrink them to the text's size.
    expect(rule(".awardGlyph")).toMatch(/inline-size:\s*22px/);
    expect(rule(".bombPlantedIcon .bombIcon")).toMatch(/inline-size:\s*26px/);
  });
});
