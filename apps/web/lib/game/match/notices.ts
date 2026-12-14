// The game's centre notices ("You have insufficient funds!", "Switched to Burst-Fire mode") in our words, beside what
// each is about (design/hud-feed-notices.html, option B): buying's refusals above the money, the weapon's fire mode and
// refusals above the ammunition, the rest under the crosshair. The server sends each as a localisation token to the
// centre of the screen (TextMsg, HUD_PRINTCENTER). A token not listed here, and a plugin's own centre text, stays the
// game's. Pure, so each one is tested.

/** Where a notice shows: above the money, above the weapon's ammunition, or under the crosshair. */
export type NoticeSpot = "money" | "weapon" | "centre";
/** A refusal (red), the weapon's fire mode (the ammunition's orange), the bomb (its own orange) or news (blue). */
export type NoticeTone = "refused" | "mode" | "bomb" | "info";
export type NoticeIcon = "coin" | "clock" | "cart" | "ban" | "pin" | "bomb" | "defuser";
export type FireMode = "semi" | "burst" | "auto";

export type Notice = {
  spot: NoticeSpot;
  tone: NoticeTone;
  /** None for a fire mode, which shows the mode as pips instead. */
  icon?: NoticeIcon;
  text: string;
  /** A teammate the notice is about, shown before the text in their team's colour. */
  who?: string;
  /** The weapon's new fire mode. */
  fire?: FireMode;
  /** Money we can't afford: the money flashes red and shakes. */
  broke?: true;
  /** Buying is over until the next round: the BUY flag is struck through. */
  buyClosed?: true;
};

const buying = (icon: NoticeIcon, text: string): Notice => ({ spot: "money", tone: "refused", icon, text });
const closed = (text: string): Notice => ({ ...buying("clock", text), buyClosed: true });
const fire = (mode: FireMode, text: string): Notice => ({ spot: "weapon", tone: "mode", text, fire: mode });
const centre = (tone: NoticeTone, icon: NoticeIcon, text: string): Notice => ({ spot: "centre", tone, icon, text });
const teammate =
  (text: string) =>
  (args: readonly string[]): Notice => ({ ...centre("bomb", "bomb", text), who: args[0] || "A teammate" });

/** The game's tokens (lower case, without the "#") and our notice for each. */
const NOTICES = new Map<string, Notice | ((args: readonly string[]) => Notice)>(
  Object.entries({
    not_enough_money: { ...buying("coin", "Not enough money"), broke: true },
    // "%s1 seconds have passed. You can't buy anything now!"
    cant_buy: closed("Buy time is over"),
    vip_cant_buy: closed("The VIP can't buy anything"),
    ct_cant_buy: closed("CTs can't buy on this map"),
    terrorist_cant_buy: closed("Terrorists can't buy on this map"),
    cannot_buy_this: buying("ban", "You can't buy that"),
    weapon_not_available: buying("ban", "That isn't for your team"),
    // 'The "%s1" is not available for your team to buy.', for a buy command typed or bound.
    alias_not_avail: buying("ban", "That isn't for your team"),
    cstrike_already_own_weapon: buying("cart", "You already have that"),
    already_have_kevlar: buying("cart", "You already have armour"),
    already_have_kevlar_helmet: buying("cart", "You already have armour and a helmet"),
    already_have_one: buying("cart", "You already have one"),
    cannot_carry_anymore: buying("cart", "You can't carry any more"),

    switch_to_semiauto: fire("semi", "Semi-automatic"),
    switch_to_burstfire: fire("burst", "Burst fire"),
    switch_to_fullauto: fire("auto", "Automatic"),
    weapon_cannot_be_dropped: { spot: "weapon", tone: "refused", icon: "ban", text: "This weapon can't be dropped" },

    c4_plant_at_bomb_spot: centre("bomb", "pin", "Plant the bomb on a bomb site"),
    c4_activated_at_bomb_spot: centre("bomb", "pin", "Plant the bomb on a bomb site"),
    c4_plant_must_be_on_ground: centre("bomb", "bomb", "Stand on the ground to plant"),
    c4_arming_cancelled: centre("refused", "bomb", "Arming stopped: plant on a bomb site"),
    c4_defuse_must_be_on_ground: centre("info", "defuser", "Stand on the ground to defuse"),
    got_bomb: centre("bomb", "bomb", "You picked up the bomb"),
    got_defuser: centre("info", "defuser", "You picked up a defuse kit"),
    // To the other terrorists, with the carrier's name.
    game_bomb_drop: teammate("dropped the bomb"),
    game_bomb_pickup: teammate("picked up the bomb"),
    command_not_available: centre("refused", "ban", "You can't do that now"),
  }),
);

/**
 * The game's word that a defuse has started, with a kit or without: the keypad says it (keypad.ts), and a notice would
 * sit where the keypad is, under the crosshair.
 */
const SAID_BY_KEYPAD: ReadonlySet<string> = new Set([
  "defusing_bomb_with_defuse_kit",
  "defusing_bomb_without_defuse_kit",
]);

/** Whether a centre text from the game is one the keypad says instead, so neither the game nor a notice shows it. */
export const saidByKeypad = (text: string): boolean =>
  text.startsWith("#") && SAID_BY_KEYPAD.has(text.slice(1).toLowerCase());

/** Our notice for a centre text from the game, or null when the game keeps it. */
export function centreNotice(text: string, args: readonly string[] = []): Notice | null {
  if (!text.startsWith("#")) return null;
  const entry = NOTICES.get(text.slice(1).toLowerCase());
  if (entry === undefined) return null;
  return typeof entry === "function" ? entry(args) : entry;
}

/** How long a notice shows: the game's centre text shows for two seconds (scr_centertime), ours a moment longer. */
export const NOTICE_SHOW_MS = 2500;

/** Where a notice shows on our HUD: above the money and the ammunition only while we're alive to have them. */
export const noticeSpot = (notice: Notice, alive: boolean): NoticeSpot => (alive ? notice.spot : "centre");

/** The pips a fire mode shows: one shot, three, or a run. */
export const FIRE_PIPS: Readonly<Record<FireMode, number>> = { semi: 1, burst: 3, auto: 5 };
