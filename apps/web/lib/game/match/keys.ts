// Which keys the in-game screens take, and what each does. Pure: the screen asks `routeKey` and acts on the answer;
// keys it doesn't take go on to the game.
//
//   Tab (hold) scoreboard · M team picker · B buy, then a category and an item (B 4 3) · F3 rebuy · F4 autobuy
//   4 brings out a grenade, and the next one carried at each press (grenades.ts)
//   K, while dead, starts a vote kick where the server allows it now (voteKick.ts)
//   F2 opens the admin command bar on servers with Frag16 Server's admins (adminBar.ts), which then has the keyboard
//   ` (~) never opens the game's console: it opens the admin bar for admins, and does nothing for anyone else
//   In the buy screen, 6 / 7 fill up on ammo, , / . buy a magazine, Backspace goes back to the categories
//   1–0 pick in an open menu · Esc closes ours, or pauses when none is open; held down, it pauses once
//   In the skin step, ↑↓ preview a look and Enter picks it
//   Shift+F or F8 shows or hides the FPS counter, over anything of ours (F alone stays the flashlight)
//   Y and U open our chat box, to say to everyone or to the team (chatBox.ts), which then has the keyboard
//   On CSDM servers B opens the loadout screen in place of the buy screen (csdm.ts), and Enter puts the quick bar away
//   On War3FT servers (design/war3-shop-races.html): - and = open its shops 1 and 2, as 9 and 0 do in the buy screen;
//   H is the race key (Shadow Hunter's Serpent Ward, Undead's levitation); middle click is the ultimate (routeMouse).
//   In its race menu, ← → (or ↑ ↓) open another race in the film strip and Enter picks it
//   In its race menu, B does nothing: the game's buy menu would take the race menu's place and leave no race picked
import type { Role } from "./admin";
import { AMMO_KEYS, AMMO_SHORTCUTS, type BuyRules, type BuyTeam, findGroup, findItem } from "./buy";
import type { ChatAudience } from "./chatBox";
import { gunsCommand, type Loadout, loadoutKey, type LoadoutScreen, openLoadout } from "./csdm";
import { keyAllowed } from "./menu";
import type { Menu } from "./state";
import { VOTE_KICK_COMMAND } from "./voteKick";
import { RACE_ACTIONS, ULTIMATE_COMMAND } from "./war3Races";
import { SHOP_COMMANDS, SHOP_KEYS, type ShopPage, shopPageOf } from "./war3Shop";

export type KeyContext = {
  menu: Menu | null;
  /** Our buy screen is open (B), and the first digit typed in it, if any. */
  buy: { open: boolean; first: number | null };
  team: BuyTeam | null;
  /** What this server's buy screen offers beyond the stock list. */
  rules: BuyRules;
  buyZone: boolean;
  /** The look the skin step shows large (0 for the first). */
  preview: number;
  /** The command that brings out the next grenade (grenadeCommand); null when none is carried. */
  grenade: string | null;
  /** The HUD's vote kick button shows, ready to press. */
  voteKick: boolean;
  /** The player's role on a server that runs Frag16 Server's admins, where F2 opens the command bar; null elsewhere. */
  admin: Role | null;
  /**
   * On Frag16 Server's CSDM: the loadout screen while open, whether the quick bar shows, and the guns kept for the
   * screen to start from. Null on other servers.
   */
  csdm: { screen: LoadoutScreen | null; quick: boolean; kept: Loadout | null } | null;
  /** On War3FT servers, the player's race (0 before one is picked) and level; absent or null elsewhere. */
  war3?: { race: number; level: number } | null;
  /** While War3FT's race menu is open: the key of the race its film strip has open, which Enter picks. */
  raceKey?: number | null;
};

export type KeyResult = {
  /** Keep the key from the game. */
  take: boolean;
  /** Console commands to run, in order. */
  commands?: string[];
  /** New buy screen state; omitted when unchanged. */
  buy?: KeyContext["buy"];
  closeMenu?: boolean;
  scoreboard?: boolean;
  /** Open our chat box, saying to everyone or to the team. */
  chat?: ChatAudience;
  /** Esc with nothing of ours open: the game screen's Esc menu. */
  pause?: boolean;
  /** Skin step: move the preview by this many looks. */
  preview?: -1 | 1;
  /** Open the admin command bar. */
  admin?: true;
  /** Show or hide the FPS counter. */
  fps?: true;
  /** CSDM's loadout screen as it becomes, null to close it; omitted when unchanged. */
  loadout?: LoadoutScreen | null;
  /** CSDM's guns, taken in the loadout screen: the command for them is in `commands`, and they are kept. */
  guns?: Loadout;
  /** Put CSDM's quick bar away. */
  quick?: false;
  /** War3FT's race menu: open the race before or after in the film strip. */
  raceFocus?: -1 | 1;
};

const CLOSED = { open: false, first: null };

/** Keys besides digits that CSDM's loadout screen answers. */
const SCREEN_KEYS = new Set(["Escape", "KeyB", "Enter", "NumpadEnter", "Backspace"]);

/**
 * The key that opens the game's console: the one left of 1 on most keyboards, or whichever types ` or ~ in this
 * layout, as the engine may read either. The screen passes it to routeKey and barKey as "Backquote".
 */
export const isConsoleKey = (code: string, key: string): boolean => code === "Backquote" || key === "`" || key === "~";

/** 1–9 and 0 (as 10) from KeyboardEvent.code, so it works on any keyboard layout. */
export function digitOf(code: string): number | null {
  const m = code.match(/^(?:Digit|Numpad)(\d)$/);
  if (!m) return null;
  const n = Number(m[1]);
  return n === 0 ? 10 : n;
}

/**
 * Esc as the Esc menu has it, while it shows or where nothing of ours is open: a press opens or closes the menu, and
 * its repeats do nothing (holding Esc down is how a player leaves full screen where the page keeps Esc, and the menu
 * stays open as they do). Neither reaches the game. Null for any other key, or a key up.
 */
export function pauseEsc(code: string, type: string, repeat: boolean): "toggle" | "hold" | null {
  if (code !== "Escape" || type !== "keydown") return null;
  return repeat ? "hold" : "toggle";
}

/** Shift+F or F8: the FPS counter's keys (design/hud-fps.html). */
export const isFpsKey = (code: string, shift: boolean): boolean => code === "F8" || (code === "KeyF" && shift);

/** The War3FT shop page - and = open, if the key is one of them. */
const pageKey = (code: string): ShopPage | null => (code === "Minus" ? 1 : code === "Equal" ? 2 : null);

/** The command War3FT's own keys send on a War3FT server: its shops on - and =, and the race key's action on H. */
function war3Command(code: string, ctx: KeyContext): string | null {
  if (!ctx.war3) return null;
  const page = pageKey(code);
  if (page) return SHOP_COMMANDS[page];
  return code === "KeyH" ? (RACE_ACTIONS[ctx.war3.race]?.command ?? null) : null;
}

/** Middle click's commands on a War3FT server: the ultimate, whatever the race. Null for other buttons and servers. */
export function routeMouse(button: number, ctx: Pick<KeyContext, "war3">): string[] | null {
  return button === 1 && ctx.war3 ? [ULTIMATE_COMMAND] : null;
}

export function routeKey(code: string, down: boolean, ctx: KeyContext, shift = false): KeyResult {
  // Over anything of ours: the bar closes the buy screen as it opens.
  const openBar: KeyResult = { take: true, admin: true, buy: ctx.buy.open ? CLOSED : undefined };
  // The game's console stays shut.
  if (code === "Backquote") return down && ctx.admin !== null && ctx.admin !== "none" ? openBar : { take: true };
  if (isFpsKey(code, shift)) return down ? { take: true, fps: true } : { take: true };
  // The game never sees Y or U, so its own chat line never opens; ours opens over any screen.
  if (code === "KeyY" || code === "KeyU")
    return down ? { take: true, chat: code === "KeyY" ? "all" : "team" } : { take: true };
  if (code === "Tab") return { take: true, scoreboard: down };
  if (code === "F2" && ctx.admin !== null) return down ? openBar : { take: true };
  const screen = ctx.csdm?.screen ?? null;
  const war3 = war3Command(code, ctx);
  // War3FT's race menu is open: B would replace it with the buy menu (server and client), leaving the player raceless.
  if (code === "KeyB" && ctx.menu?.kind === "text" && ctx.raceKey != null) return { take: true };
  if (!down)
    return {
      take: war3 !== null || (digitOf(code) !== null && (ctx.buy.open || ctx.menu !== null || screen !== null)),
    };
  let digit = digitOf(code);

  // CSDM's loadout screen takes its own keys; the rest still move the player.
  if (screen) {
    if (digit === null && !SCREEN_KEYS.has(code)) return { take: false };
    const { screen: next, take } = loadoutKey(screen, code, digit);
    return take
      ? { take: true, loadout: next, guns: take, commands: [gunsCommand(take)] }
      : { take: true, loadout: next };
  }

  // War3FT's keys work over its menus and the buy screen, where a shop opens as its category.
  if (war3 !== null) {
    const page = pageKey(code);
    return page && ctx.buy.open
      ? { take: true, commands: [war3], buy: { open: true, first: SHOP_KEYS[page] } }
      : { take: true, commands: [war3] };
  }

  if (ctx.buy.open) {
    // Leaving one of War3FT's shops closes War3FT's menu behind it.
    const shop = shopPageOf(ctx.buy.first) !== null;
    if (code === "Escape" || code === "KeyB")
      return shop ? { take: true, buy: CLOSED, closeMenu: true } : { take: true, buy: CLOSED };
    const magazine = AMMO_SHORTCUTS[code];
    if (magazine) return { take: true, commands: [magazine.command] };
    if (code === "Backspace")
      return ctx.buy.first === null
        ? { take: true }
        : { take: true, buy: { open: true, first: null }, ...(shop ? { closeMenu: true } : {}) };
    if (digit === null || !ctx.team) return { take: false };
    if (ctx.buy.first === null) {
      const ammo = AMMO_KEYS[digit];
      if (ammo) return { take: true, commands: [ammo.command], buy: CLOSED };
      // 9 and 0 open War3FT's shops: War3FT sends its menu, and the category shows it.
      const page = ctx.war3 ? shopPageOf(digit) : null;
      if (page) return { take: true, commands: [SHOP_COMMANDS[page]], buy: { open: true, first: digit } };
      // A key with no category does nothing.
      return findGroup(ctx.team, digit, ctx.rules) ? { take: true, buy: { open: true, first: digit } } : { take: true };
    }
    // In War3FT's shops, an item is its number in War3FT's menu; 0 (War3FT's Exit) buys nothing.
    if (shop) {
      return digit === 10
        ? { take: true }
        : { take: true, commands: [`menuselect ${digit}`], buy: CLOSED, closeMenu: true };
    }
    // An item the category lacks leaves the category open.
    const item = findItem(ctx.team, `${ctx.buy.first}${digit === 10 ? 0 : digit}`, ctx.rules);
    return item ? { take: true, commands: [item.command], buy: CLOSED } : { take: true };
  }

  const menu = ctx.menu;
  if (menu) {
    if (code === "Escape") return { take: true, closeMenu: true };
    if (menu.kind === "game" && menu.screen === "skin") {
      if (code === "ArrowUp" || code === "ArrowLeft") return { take: true, preview: -1 };
      if (code === "ArrowDown" || code === "ArrowRight") return { take: true, preview: 1 };
      // Enter picks the look on show, as its number key would.
      if (code === "Enter" || code === "NumpadEnter") digit = ctx.preview + 1;
    }
    if (menu.kind === "text" && ctx.raceKey != null) {
      if (code === "ArrowLeft" || code === "ArrowUp") return { take: true, raceFocus: -1 };
      if (code === "ArrowRight" || code === "ArrowDown") return { take: true, raceFocus: 1 };
      if (code === "Enter" || code === "NumpadEnter") digit = ctx.raceKey;
    }
    if (digit === null) return { take: false };
    if (!keyAllowed(menu.keys, digit)) return { take: true };
    if (menu.kind === "game" && menu.source === "vgui" && menu.screen !== "buy") {
      return {
        take: true,
        commands: [`${menu.screen === "team" ? "jointeam" : "joinclass"} ${digit}`],
        closeMenu: true,
      };
    }
    return { take: true, commands: [`menuselect ${digit}`], closeMenu: true };
  }

  switch (code) {
    case "KeyM":
      return { take: true, commands: ["chooseteam"] };
    case "KeyB":
      // Nothing is for sale on CSDM: B chooses the guns to come back with.
      if (ctx.csdm) return { take: true, loadout: openLoadout(ctx.csdm.kept), quick: false };
      // Outside a buy zone the server says why it can't open.
      return ctx.buyZone && ctx.team
        ? { take: true, buy: { open: true, first: null } }
        : { take: true, commands: ["buy"] };
    case "F3":
      return { take: true, commands: ["rebuy"] };
    case "F4":
      return { take: true, commands: ["autobuy"] };
    case "Escape":
      return { take: true, pause: true };
    case "Digit4":
      // Without grenades the game's own slot 4 stays.
      return ctx.grenade ? { take: true, commands: [ctx.grenade] } : { take: false };
    case "KeyK":
      return ctx.voteKick ? { take: true, commands: [VOTE_KICK_COMMAND] } : { take: false };
    case "Enter":
    case "NumpadEnter":
      return ctx.csdm?.quick ? { take: true, quick: false } : { take: false };
    default:
      return { take: false };
  }
}
