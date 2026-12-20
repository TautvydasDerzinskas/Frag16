import { describe, expect, it } from "vitest";
import type { PlayerInfo } from "../engine/players";
import type { Admin, Role } from "./admin";
import {
  type Bar,
  barKey,
  type BarKey,
  barView,
  type BarView,
  choose,
  CLOSED_BAR,
  itemsOf,
  levelOf,
  matchOf,
  openBar,
  playedText,
  titleOf,
  withQuery,
} from "./adminBar";
import { isConsoleKey, type KeyContext, routeKey } from "./keys";
import { DEFAULT_RULES } from "./buy";
import type { Player } from "./state";

const info = (index: number, name: string, me = false): PlayerInfo => ({
  index,
  name,
  ping: 30,
  loss: 0,
  me,
  spectator: false,
  model: "",
  bot: false,
});
const score = (team: Player["team"], frags = 0, dead = false): Player => ({
  team,
  frags,
  deaths: 0,
  dead,
  bomb: false,
  vip: false,
});

const ROSTER = [
  info(1, "Rook", true),
  info(2, "viper"),
  info(3, "Moss"),
  info(4, "[POD]Monk"),
  info(5, "Ghost"),
  info(6, "Newbie"),
];
const SCORES: Record<number, Player> = {
  1: score("CT"),
  2: score("T", 3),
  3: score("CT", 12),
  4: score("T", 1),
  5: score("SPECTATOR"),
  6: score("UNASSIGNED"),
};
const admin = (role: Role, bots = true): Admin => ({
  role,
  lists: {
    bots,
    map: "de_dust2",
    // Newbie (6) joined after the list: no user ID yet.
    players: {
      1: { userid: 11, role, bot: false },
      2: { userid: 12, role: "none", bot: false },
      3: { userid: 13, role: "none", bot: false },
      4: { userid: 14, role: "none", bot: true },
      5: { userid: 15, role: "admin", bot: false },
    },
    maps: [
      { name: "de_dust2", minutes: 0 },
      { name: "cs_office", minutes: null },
      { name: "de_dust", minutes: 1500 },
      { name: "de_aztec", minutes: 45 },
      { name: "awp_dust", minutes: 200 },
    ],
  },
});
const viewFor = (role: Role, bots = true, scores = SCORES): BarView => barView(admin(role, bots), ROSTER, scores);

const key = (code: string, over: Partial<BarKey> = {}): BarKey => ({
  code,
  key: code.startsWith("Key") ? code.slice(3).toLowerCase() : code,
  shift: false,
  caretAtEnd: true,
  ...over,
});
/** Presses keys in turn, collecting the commands they send. */
function press(bar: Bar, view: BarView, ...codes: (string | BarKey)[]) {
  const commands: string[] = [];
  let take = true;
  for (const code of codes) {
    const step = barKey(bar, typeof code === "string" ? key(code) : code, view);
    bar = step.bar;
    take = step.take;
    commands.push(...(step.commands ?? []));
  }
  return { bar, commands, take };
}
const open = (view: BarView, query = "") => withQuery(openBar(CLOSED_BAR, view.role), query);
const labels = (bar: Bar, view: BarView) => itemsOf(bar, view).map((i) => i.label);
const keys = (bar: Bar, view: BarView) => itemsOf(bar, view).map((i) => `${i.key ?? ""} ${i.label}`);
/** The bar on a player's level, by name. */
function onPlayer(view: BarView, name: string): Bar {
  const bar = open(view, name);
  const index = itemsOf(bar, view).findIndex((i) => i.label === name);
  return choose({ ...bar, selected: index }, itemsOf(bar, view)[index], view).bar;
}

describe("admin bar: what it shows", () => {
  it("lists everyone but us by name, with user IDs and roles from the plugin and teams from the scoreboard", () => {
    const view = viewFor("admin");
    expect(view.players.map((p) => p.name)).toEqual(["[POD]Monk", "Ghost", "Moss", "Newbie", "viper"]);
    expect(view.players.find((p) => p.name === "Moss")).toEqual({
      index: 3,
      name: "Moss",
      team: "CT",
      frags: 12,
      dead: false,
      userid: 13,
      role: "none",
      bot: false,
    });
    expect(view.players.find((p) => p.name === "Newbie")?.userid).toBeNull();
    expect(view.maps.map((m) => m.name)).toEqual(["awp_dust", "cs_office", "de_aztec", "de_dust", "de_dust2"]);
    expect(barView(null, ROSTER, SCORES)).toMatchObject({
      role: "none",
      loaded: false,
      players: expect.any(Array),
      maps: [],
    });
  });

  it("shows a new admin everything they can do before they type: commands, players, then maps", () => {
    const view = viewFor("admin");
    const items = itemsOf(open(view), view);
    expect([...new Set(items.map((i) => i.group))]).toEqual(["commands", "players", "maps"]);
    expect(items.filter((i) => i.group === "commands").map((i) => i.label)).toEqual([
      "Restart the round",
      "Restart the map",
      "Start a map vote",
      "Add a bot",
      "Remove a bot",
      "Remove every bot",
    ]);
    expect(items.find((i) => i.id === "bot-add")?.detail).toBe("1 bot now");
    expect(items.find((i) => i.label === "Moss")?.detail).toBe("CT · 12 kills");
    expect(items.find((i) => i.label === "[POD]Monk")?.detail).toBe("T · 1 kill · bot");
    expect(items.find((i) => i.label === "Ghost")?.detail).toBe("Spectator · admin");
    expect(items.find((i) => i.label === "de_dust2")?.detail).toBe("playing now");
  });

  it("offers only what the role allows, and bots only where the server runs them", () => {
    const moderator = viewFor("moderator");
    expect(labels(open(moderator), moderator).slice(0, 2)).toEqual(["Start a map vote", "[POD]Monk"]);
    const noBots = viewFor("admin", false);
    expect(labels(open(noBots), noBots).filter((l) => l.includes("bot"))).toEqual([]);
    // With no bot in now, there's none to remove.
    const lists = admin("admin").lists!;
    const noneLeft = barView(
      {
        role: "admin",
        lists: { ...lists, players: { ...lists.players, 4: { userid: 14, role: "none", bot: false } } },
      },
      ROSTER,
      SCORES,
    );
    expect(labels(open(noneLeft), noneLeft).filter((l) => l.includes("bot"))).toEqual(["Add a bot"]);
  });

  it("finds by a name's start first, then a word's start, then anywhere, and marks where", () => {
    expect(matchOf("de_dust", "de")).toEqual({ score: 0, range: [0, 2] });
    expect(matchOf("de_dust2", "dust")).toEqual({ score: 1, range: [3, 7] });
    // "us" inside a word, the first place it's found.
    expect(matchOf("de_dust", "us")).toEqual({ score: 2, range: [4, 6] });
    expect(matchOf("Restart the round", "rr", ["restart", "rr"])).toEqual({ score: 1 });
    expect(matchOf("Moss", "x")).toBeNull();
    const view = viewFor("admin");
    const found = itemsOf(open(view, "dust"), view);
    expect(found.map((i) => i.label)).toEqual(["awp_dust", "de_dust", "de_dust2"]);
    expect(itemsOf(open(view, "MO"), view).map((i) => i.label)).toEqual(["Moss", "[POD]Monk"]);
    expect(itemsOf(open(view, "rr"), view).map((i) => i.label)).toEqual(["Restart the round"]);
    expect(itemsOf(open(view, "bots"), view).map((i) => i.id)).toEqual(["bot-add", "bot-remove", "bot-kick"]);
  });

  it("says how long ago a map ran", () => {
    expect([0, null, 5, 61, 1440, 2 * 1440, 20 * 1440].map(playedText)).toEqual([
      "playing now",
      "never played",
      "5 min ago",
      "1 h ago",
      "yesterday",
      "2 days ago",
      "2 weeks ago",
    ]);
  });
});

describe("admin bar: a player's actions", () => {
  it("gives an admin every action on a living player, on letter keys, without their own team", () => {
    const view = viewFor("admin");
    const bar = onPlayer(view, "Moss");
    expect(titleOf(bar, view)).toEqual({ label: "Moss", detail: "CT · 12 kills", team: "CT" });
    expect(keys(bar, view)).toEqual([
      "S Slap",
      "Y Slay",
      "T Move to the terrorists",
      "P Move to the spectators",
      "K Kick",
      "B Ban…",
      "A Make a moderator",
    ]);
    expect(press(bar, view, "KeyK").commands).toEqual(["oa_kick 13"]);
    expect(press(bar, view, "KeyT").commands).toEqual(["oa_team 13 T"]);
    expect(press(bar, view, "KeyA").commands).toEqual(["oa_grant 13 moderator"]);
  });

  it("leaves the dead unslapped, bots unkicked and unbanned, and gives the owner a choice of roles", () => {
    const view = viewFor("owner", true, { ...SCORES, 2: score("T", 3, true) });
    expect(keys(onPlayer(view, "viper"), view)).toEqual([
      "C Move to the counter-terrorists",
      "P Move to the spectators",
      "K Kick",
      "B Ban…",
      "A Make an admin…",
    ]);
    expect(keys(onPlayer(view, "[POD]Monk"), view)).toEqual([
      "S Slap",
      "Y Slay",
      "C Move to the counter-terrorists",
      "P Move to the spectators",
    ]);
    const roles = press(onPlayer(view, "viper"), view, "KeyA").bar;
    expect(titleOf(roles, view)?.label).toBe("Make viper…");
    expect(keys(roles, view)).toEqual(["1 Moderator", "2 Admin"]);
    expect(press(roles, view, "Digit2").commands).toEqual(["oa_grant 12 admin"]);
  });

  it("doesn't act on another admin, except the owner taking the role away", () => {
    const admins = viewFor("admin");
    expect(itemsOf(onPlayer(admins, "Ghost"), admins)).toEqual([
      expect.objectContaining({ label: "Ghost is an admin: admins don't act on each other.", does: { kind: "none" } }),
    ]);
    const owner = viewFor("owner");
    expect(keys(onPlayer(owner, "Ghost"), owner)).toEqual(["R Take their admin role away"]);
    expect(press(onPlayer(owner, "Ghost"), owner, "KeyR").commands).toEqual(["oa_revoke 15"]);
  });

  it("bans for as long as the role allows, by digit", () => {
    const moderator = viewFor("moderator");
    const bans = press(onPlayer(moderator, "Moss"), moderator, "KeyB").bar;
    expect(titleOf(bans, moderator)?.label).toBe("Ban Moss");
    expect(keys(bans, moderator)).toEqual(["1 30 minutes", "2 A day"]);
    expect(press(bans, moderator, "Digit2")).toMatchObject({ commands: ["oa_ban 13 1440"], bar: { open: false } });
    const owner = viewFor("owner");
    expect(press(onPlayer(owner, "Moss"), owner, "KeyB", "Numpad4").commands).toEqual(["oa_ban 13 0"]);
  });

  it("waits for a player the plugin hasn't listed yet, and says when one has left", () => {
    const view = viewFor("admin");
    const bar = onPlayer(view, "Newbie");
    expect(itemsOf(bar, view).map((i) => i.does.kind)).toEqual(["none"]);
    const left = barView(
      admin("admin"),
      ROSTER.filter((p) => p.name !== "Moss"),
      SCORES,
    );
    expect(labels(onPlayer(view, "Moss"), left)).toEqual(["They've left the server."]);
  });

  it("stays open for another slap, and closes after anything else", () => {
    const view = viewFor("admin");
    const slapped = press(onPlayer(view, "Moss"), view, "KeyS", "KeyS");
    expect(slapped.commands).toEqual(["oa_slap 13", "oa_slap 13"]);
    expect(slapped.bar.open).toBe(true);
    expect(press(onPlayer(view, "Moss"), view, "KeyY").bar.open).toBe(false);
  });
});

describe("admin bar: maps and the vote", () => {
  it("changes the map now, but not to the map now, and not for a moderator", () => {
    const view = viewFor("admin");
    const dust = press(open(view, "de_dust"), view, "Enter").bar;
    expect(levelOf(dust)).toEqual({ kind: "map", name: "de_dust" });
    expect(titleOf(dust, view)).toEqual({ label: "de_dust", detail: "yesterday" });
    expect(press(dust, view, "KeyC").commands).toEqual(["oa_map de_dust"]);
    expect(keys(press(open(view, "de_dust2"), view, "Enter").bar, view)).toEqual(["V Put it on the next vote"]);
    const moderator = viewFor("moderator");
    expect(keys(press(open(moderator, "de_dust"), moderator, "Enter").bar, moderator)).toEqual([
      "V Put it on the next vote",
    ]);
  });

  it("picks maps for the next vote, keeps them while closed, and starts the vote with them", () => {
    const view = viewFor("admin");
    let bar = press(open(view, "aztec"), view, "Enter", "KeyV").bar;
    // Back to the search, as it was, with the map picked.
    expect(levelOf(bar)).toEqual({ kind: "search" });
    expect(bar.query).toBe("aztec");
    expect(bar.picked).toEqual(["de_aztec"]);
    bar = press(withQuery(bar, "office"), view, "Enter", "KeyV", "F2").bar;
    expect(bar).toMatchObject({ open: false, picked: ["de_aztec", "cs_office"] });
    bar = openBar(bar, "admin");
    const vote = itemsOf(withQuery(bar, "vote"), view)[0]!;
    expect(vote.detail).toBe("de_aztec, cs_office and 3 played least lately");
    const started = choose(bar, vote, view);
    expect(started).toMatchObject({ commands: ["oa_vote de_aztec cs_office"], bar: { open: false, picked: [] } });
    // V again takes a map off.
    const off = press(withQuery({ ...bar, picked: ["de_aztec"] }, "aztec"), view, "Enter", "KeyV").bar;
    expect(off.picked).toEqual([]);
  });

  it("holds five maps", () => {
    const view = viewFor("admin");
    const full = { ...open(view, "dust"), picked: ["a", "b", "c", "d", "e"] };
    expect(labels(press(full, view, "Enter").bar, view)).toEqual([
      "Change to awp_dust now",
      "The next vote has its 5 maps.",
    ]);
    expect(itemsOf(withQuery(full, "vote"), view)[0]?.detail).toBe("a, b, c, d, e");
  });
});

describe("admin bar: keys", () => {
  it("lets the box type, and moves the caret with the arrows until it reaches the end", () => {
    const view = viewFor("admin");
    expect(press(open(view), view, key("KeyM", { key: "m" })).take).toBe(false);
    expect(press(open(view, "Moss"), view, "Backspace").take).toBe(false);
    expect(press(open(view, "Moss"), view, "ArrowLeft").take).toBe(false);
    expect(press(open(view, "Moss"), view, key("ArrowRight", { caretAtEnd: false })).take).toBe(false);
    // At the end, → opens the player, like Enter.
    expect(levelOf(press(open(view, "Moss"), view, "ArrowRight").bar)).toEqual({ kind: "player", index: 3 });
  });

  it("goes up a level with Esc, then clears the search, then closes; F2 closes from anywhere", () => {
    const view = viewFor("admin");
    const bans = press(onPlayer(view, "Moss"), view, "KeyB").bar;
    let bar = press(bans, view, "Escape").bar;
    expect(levelOf(bar)).toEqual({ kind: "player", index: 3 });
    // Back on the player's level, Ban… is chosen again.
    expect(itemsOf(bar, view)[bar.selected]?.label).toBe("Ban…");
    bar = press(bar, view, "Escape").bar;
    expect(levelOf(bar)).toEqual({ kind: "search" });
    expect(itemsOf(bar, view)[bar.selected]?.label).toBe("Moss");
    bar = press(bar, view, "Escape").bar;
    expect(bar).toMatchObject({ open: true, query: "" });
    expect(press(bar, view, "Escape").bar.open).toBe(false);
    expect(press(bans, view, "F2").bar.open).toBe(false);
    // So does the console key, which opens it for admins.
    expect(press(bans, view, "Backquote")).toMatchObject({ bar: { open: false }, take: true });
    // ← and Backspace go up too, off the search.
    expect(levelOf(press(bans, view, "ArrowLeft").bar).kind).toBe("player");
    expect(levelOf(press(bans, view, "Backspace").bar).kind).toBe("player");
  });

  it("moves round the results, and Tab jumps to the next group", () => {
    const view = viewFor("admin");
    const bar = open(view);
    const items = itemsOf(bar, view);
    expect(press(bar, view, "ArrowUp").bar.selected).toBe(items.length - 1);
    expect(items[press(bar, view, "Tab").bar.selected]?.group).toBe("players");
    expect(items[press(bar, view, "Tab", "Tab").bar.selected]?.group).toBe("maps");
    expect(press(bar, view, "Tab", "Tab", "Tab").bar.selected).toBe(0);
    expect(items[press(bar, view, key("Tab", { shift: true })).bar.selected]?.group).toBe("maps");
  });

  it("restarts the map at once, finding it by its words, and only for admins", () => {
    const view = viewFor("admin");
    expect(itemsOf(open(view, "new game"), view).map((i) => i.label)).toEqual(["Restart the map"]);
    expect(press(open(view, "new game"), view, "Enter")).toMatchObject({
      commands: ["oa_newgame"],
      bar: { open: false },
    });
    const moderator = viewFor("moderator");
    expect(labels(open(moderator, "new game"), moderator)).not.toContain("Restart the map");
  });

  it("stays open to add another bot", () => {
    const view = viewFor("admin");
    const added = press(open(view, "add bot"), view, "Enter", "Enter");
    expect(added.commands).toEqual(["oa_bots add", "oa_bots add"]);
    expect(added.bar.open).toBe(true);
    expect(press(open(view, "rr"), view, "Enter")).toMatchObject({ commands: ["oa_restart"], bar: { open: false } });
  });

  it("keeps other keys from the game on a level, doing nothing", () => {
    const view = viewFor("admin");
    const step = press(onPlayer(view, "Moss"), view, "KeyW");
    expect(step).toMatchObject({ take: true, commands: [] });
    expect(levelOf(step.bar).kind).toBe("player");
  });
});

describe("admin bar: an invite code", () => {
  it("opens as a code box for a player without a role, and joins with the code", () => {
    const view = barView({ role: "none", lists: null }, ROSTER, SCORES);
    const bar = openBar(CLOSED_BAR, "none");
    expect(levelOf(bar)).toEqual({ kind: "code" });
    expect(itemsOf(bar, view).map((i) => i.does.kind)).toEqual(["none"]);
    expect(press(bar, view, "Enter").commands).toEqual([]);
    expect(press(withQuery(bar, "7k2-qx9"), view, "Enter")).toMatchObject({
      commands: ["admin 7k2-qx9"],
      bar: { open: false },
    });
    expect(itemsOf(withQuery(bar, '"; "'), view).map((i) => i.does.kind)).toEqual(["none"]);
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
    admin: "admin",
    csdm: null,
    ...over,
  });

  it("opens with F2 on a server with Frag16 Server's admins, over the buy screen", () => {
    expect(routeKey("F2", true, ctx({}))).toEqual({ take: true, admin: true, buy: undefined });
    expect(routeKey("F2", true, ctx({ buy: { open: true, first: 2 } }))).toMatchObject({
      admin: true,
      buy: { open: false, first: null },
    });
    expect(routeKey("F2", false, ctx({}))).toEqual({ take: true });
    expect(routeKey("F2", true, ctx({ admin: null }))).toEqual({ take: false });
    // A player without a role gets the box for an admin code.
    expect(routeKey("F2", true, ctx({ admin: "none" }))).toMatchObject({ take: true, admin: true });
  });

  // The game's console is never for players: the key that opens it opens the bar for admins, as F2 does, and does
  // nothing for anyone else, whatever is open, so it never reaches the game.
  it("opens with the console key for admins only, and never lets that key reach the game", () => {
    for (const admin of ["moderator", "admin", "owner"] as const) {
      expect(routeKey("Backquote", true, ctx({ admin }))).toEqual({ take: true, admin: true, buy: undefined });
    }
    expect(routeKey("Backquote", true, ctx({ buy: { open: true, first: 1 } }))).toMatchObject({
      admin: true,
      buy: { open: false, first: null },
    });
    for (const admin of [null, "none"] as const)
      expect(routeKey("Backquote", true, ctx({ admin }))).toEqual({ take: true });
    expect(routeKey("Backquote", false, ctx({}))).toEqual({ take: true });
    expect(
      routeKey(
        "Backquote",
        true,
        ctx({ admin: "none", menu: { kind: "game", screen: "team", keys: 3, source: "vgui" } }),
      ),
    ).toEqual({ take: true });
    // The key left of 1, or whichever types ` or ~ in the player's layout.
    expect(isConsoleKey("Backquote", "§")).toBe(true);
    expect(isConsoleKey("IntlBackslash", "`")).toBe(true);
    expect(isConsoleKey("Digit1", "~")).toBe(true);
    expect(isConsoleKey("KeyQ", "q")).toBe(false);
  });
});
