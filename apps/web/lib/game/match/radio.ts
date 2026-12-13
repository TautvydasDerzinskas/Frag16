// The radio card (design/hud-radio-streaks.html, option B): the three radio menus as tabs on Z, X and V, and the open
// menu's calls, each with an icon to find it by. The words come from the game files (withMenuWords in menu.ts); the
// icons go by the call's place in its menu, which is the same in every language. Pure, so it is tested.
import { keyAllowed, type RadioMenu, type TextMenu } from "./menu";

export type RadioIcon =
  | "shield"
  | "flag"
  | "pin"
  | "regroup"
  | "follow"
  | "fire"
  | "go"
  | "back"
  | "together"
  | "target"
  | "storm"
  | "radio"
  | "yes"
  | "eye"
  | "backup"
  | "clear"
  | "bomb"
  | "no"
  | "down";

/** Each menu's tab: the key that opens it, its short name and the console command (as a click on the tab). */
export const RADIO_TABS: readonly { menu: RadioMenu; key: string; label: string; command: string }[] = [
  { menu: "A", key: "Z", label: "Standard", command: "radio1" },
  { menu: "B", key: "X", label: "Group", command: "radio2" },
  // On V, where the join binds it: C crouches (KEY_BINDS in engine/startup.ts).
  { menu: "C", key: "V", label: "Report", command: "radio3" },
];

/** By menu and key, in the game's order: cover me, you take the point, hold this position… */
const ICONS: Readonly<Record<string, RadioIcon>> = {
  A1: "shield",
  A2: "flag",
  A3: "pin",
  A4: "regroup",
  A5: "follow",
  A6: "fire",
  B1: "go",
  B2: "back",
  B3: "together",
  B4: "target",
  B5: "storm",
  B6: "radio",
  C1: "yes",
  C2: "eye",
  C3: "backup",
  C4: "clear",
  C5: "pin",
  C6: "radio",
  C7: "bomb",
  C8: "no",
  C9: "down",
};
/** Calls about danger: taking fire, enemy spotted, need backup, the bomb's about to blow. */
const URGENT = new Set(["A6", "C2", "C3", "C7"]);

export type RadioCall = { key: number; label: string; icon: RadioIcon | undefined; urgent: boolean; disabled: boolean };

/** The open menu's calls, without its Exit (the card's footer closes it), quotes and all trimmed off the words. */
export function radioCalls(radio: RadioMenu, menu: TextMenu, keys: number): RadioCall[] {
  return menu.items
    .filter((item) => item.key !== 10)
    .map((item) => ({
      key: item.key,
      label: item.label.replace(/^"(.*)"$/, "$1").trim(),
      icon: ICONS[`${radio}${item.key}`],
      urgent: URGENT.has(`${radio}${item.key}`),
      disabled: item.disabled || !keyAllowed(keys, item.key),
    }));
}
