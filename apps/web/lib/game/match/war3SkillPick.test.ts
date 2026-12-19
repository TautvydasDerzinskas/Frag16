import { expect, it } from "vitest";
import { DEFAULT_RULES } from "./buy";
import { type KeyContext, routeKey } from "./keys";
import { parseTextMenu } from "./menu";
import type { Menu } from "./state";
import { war3SkillMenu } from "./war3Skills";

const SKILLS = "\\ySelect Skill:\\w\n\n1. Bash Level 2\\w\n2. Blink Level 1\\w\n\n0. Cancel";

const skillMenu = (): Menu => ({
  kind: "text",
  menu: parseTextMenu(SKILLS),
  text: SKILLS,
  keys: 0x203,
  closesAt: null,
});

const ctx = (over: Partial<KeyContext>): KeyContext => ({
  menu: null,
  buy: { open: false, first: null },
  team: "T",
  rules: DEFAULT_RULES,
  buyZone: true,
  preview: 0,
  grenade: null,
  voteKick: false,
  admin: null,
  csdm: null,
  war3: { race: 1, level: 4 },
  ...over,
});

// A Tome of Experience bought from the shop (B, 9, 9) levels the player up, and War3FT then shows "Select Skill:".
// The pick must reach the server as the menu's own number, and a second tome's menu must open the same way.
it("sends the skill pick after a tome bought with B, 9, 9", () => {
  const b = routeKey("KeyB", true, ctx({}));
  expect(b.buy).toEqual({ open: true, first: null });

  const category = routeKey("Digit9", true, ctx({ buy: b.buy! }));
  expect(category).toMatchObject({ take: true, commands: ["shopmenu"], buy: { open: true, first: 9 } });

  // The shop menu is on show; the second 9 is the tome. Our screens close before the server replies.
  const tome = routeKey(
    "Digit9",
    true,
    ctx({ buy: category.buy!, menu: { kind: "game", screen: "buy", keys: 0x3ff, source: "text" } }),
  );
  expect(tome).toMatchObject({
    take: true,
    commands: ["menuselect 9"],
    buy: { open: false, first: null },
    closeMenu: true,
  });

  // The skill menu arrives with nothing of ours open and takes the digit.
  expect(war3SkillMenu(parseTextMenu(SKILLS), 0x203)).toMatchObject([{ key: 1, rank: "1 → 2" }, { key: 2 }]);
  expect(routeKey("Digit1", true, ctx({ menu: skillMenu() }))).toEqual({
    take: true,
    commands: ["menuselect 1"],
    closeMenu: true,
  });
});

it("keeps a skill menu's other keys closed and Escape cancelling it", () => {
  expect(routeKey("Digit5", true, ctx({ menu: skillMenu() }))).toEqual({ take: true });
  expect(routeKey("Escape", true, ctx({ menu: skillMenu() }))).toEqual({ take: true, closeMenu: true });
});
