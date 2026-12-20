// The admin command bar (F2, or ~ for admins; design/admin-menu.html, option C). One search box finds players, maps
// and commands; a player or a map opens a level with its actions on letter keys, and a ban or a role one more with its
// choices on digits. Esc clears the search, then goes up a level, then closes; F2 or ~ closes from anywhere. A player
// without a role gets a box for an invite code instead. Pure: the bar's screen (components/game/overlay/AdminBar)
// draws what itemsOf gives and sends its keys to barKey.
import type { PlayerInfo } from "../engine/players";
import { type Admin, adminCommand, banLengths, type ListedMap, may, mayGrant, type Role, VOTE_MAPS } from "./admin";
import { digitOf } from "./keys";
import type { TeamName } from "./messages";
import type { Player } from "./state";

export type BarPlayer = {
  index: number;
  name: string;
  team: TeamName;
  frags: number;
  dead: boolean;
  /** Null until the plugin's list has them: they have only just joined. */
  userid: number | null;
  role: Role;
  bot: boolean;
};

/** What the bar shows, from the plugin's lists, the client's player list and the scoreboard. */
export type BarView = {
  role: Role;
  /** The plugin's lists have come. */
  loaded: boolean;
  bots: boolean;
  map: string;
  /** Everyone but us, by name. */
  players: readonly BarPlayer[];
  /** By name. */
  maps: readonly ListedMap[];
};

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

export function barView(
  admin: Admin | null,
  roster: readonly PlayerInfo[],
  scores: Readonly<Record<number, Player>>,
): BarView {
  const lists = admin?.lists ?? null;
  const players = roster
    .filter((p) => !p.me)
    .map((p): BarPlayer => {
      const score = scores[p.index];
      const listed = lists?.players[p.index];
      return {
        index: p.index,
        name: p.name,
        team: score?.team ?? "UNASSIGNED",
        frags: score?.frags ?? 0,
        dead: score?.dead ?? false,
        userid: listed?.userid ?? null,
        role: listed?.role ?? "none",
        bot: listed?.bot ?? false,
      };
    });
  return {
    role: admin?.role ?? "none",
    loaded: lists !== null,
    bots: lists?.bots ?? false,
    map: lists?.map ?? "",
    players: players.sort(byName),
    maps: [...(lists?.maps ?? [])].sort(byName),
  };
}

export type Level =
  | { kind: "search" }
  /** A player without a role: the invite code box. */
  | { kind: "code" }
  | { kind: "player"; index: number }
  | { kind: "ban"; index: number }
  | { kind: "role"; index: number }
  | { kind: "map"; name: string };

export type Bar = {
  open: boolean;
  /** The levels opened, the bar's own first; the last is on show. */
  stack: readonly Level[];
  /** The search box, or the invite code. */
  query: string;
  /** The item chosen on the level on show. */
  selected: number;
  /** Maps picked for the next map vote; the vote fills up the rest. Kept while the bar is closed. */
  picked: readonly string[];
};

export const CLOSED_BAR: Bar = { open: false, stack: [{ kind: "search" }], query: "", selected: 0, picked: [] };

/** The bar opened afresh for a player of `role`, with the maps picked for the vote kept. */
export const openBar = (bar: Bar, role: Role): Bar => ({
  open: true,
  stack: [role === "none" ? { kind: "code" } : { kind: "search" }],
  query: "",
  selected: 0,
  picked: bar.picked,
});

const closed = (bar: Bar): Bar => ({ ...bar, open: false });

export const levelOf = (bar: Bar): Level => bar.stack[bar.stack.length - 1]!;
/** Whether the level on show has the text box. */
export const typing = (bar: Bar): boolean => ["search", "code"].includes(levelOf(bar).kind);

export type Group = "commands" | "players" | "maps";
export const GROUP_NAMES: Record<Group, string> = { commands: "Commands", players: "Players", maps: "Maps" };

export type Does =
  | { kind: "open"; level: Level }
  /** `stay`: the bar stays open where it is (a slap, a bot), for another go. `vote`: it starts the vote, with the maps picked. */
  | { kind: "run"; commands: readonly string[]; stay?: boolean; vote?: boolean }
  /** Puts a map on the next vote, or takes it off. */
  | { kind: "pick"; map: string }
  /** A note: nothing to do. */
  | { kind: "none" };

export type BarItem = {
  id: string;
  label: string;
  detail?: string;
  /** Search results come in groups. */
  group?: Group;
  /** The key that chooses it on a player's or a map's level. */
  key?: string;
  team?: TeamName;
  /** Kicks, bans and slays, shown in red. */
  harsh?: boolean;
  /** Where the search matched the label: [start, end). */
  match?: readonly [number, number];
  does: Does;
};

/** How long ago a map ran, as the bar shows it. */
export function playedText(minutes: number | null): string {
  if (minutes === null) return "never played";
  if (minutes === 0) return "playing now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  const days = Math.floor(minutes / 1440);
  if (days === 1) return "yesterday";
  return days < 14 ? `${days} days ago` : `${Math.floor(days / 7)} weeks ago`;
}

const TEAM_TEXT: Record<TeamName, string> = { T: "T", CT: "CT", SPECTATOR: "Spectator", UNASSIGNED: "Choosing a team" };
const article = (role: Role) => (role === "admin" || role === "owner" ? "an" : "a");

/** A player as the bar describes them: "CT · 12 kills · dead". */
export function playerText(p: BarPlayer): string {
  const parts = [TEAM_TEXT[p.team]];
  if (p.team === "T" || p.team === "CT") parts.push(`${p.frags} ${p.frags === 1 ? "kill" : "kills"}`);
  if (p.bot) parts.push("bot");
  else if (p.role !== "none") parts.push(p.role);
  if (p.dead && (p.team === "T" || p.team === "CT")) parts.push("dead");
  return parts.join(" · ");
}

const note = (id: string, label: string): BarItem => ({ id, label, does: { kind: "none" } });
const run = (command: string, stay = false): Does => ({ kind: "run", commands: [command], stay });

type Match = { score: number; range?: readonly [number, number] };
/** A word starts after anything but a letter or a digit: "dust" in "de_dust", "Monk" in "[POD]Monk". */
const wordStart = (lower: string, i: number) => i === 0 || !/[\p{L}\p{N}]/u.test(lower[i - 1]!);

/** How well `query` (lower case) finds `label`: by its start, a word's start, anywhere, or one of its `words`. */
export function matchOf(label: string, query: string, words: readonly string[] = []): Match | null {
  if (!query) return { score: 0 };
  const lower = label.toLowerCase();
  const at = lower.indexOf(query);
  if (at === 0) return { score: 0, range: [0, query.length] };
  if (at < 0) return words.some((w) => w.startsWith(query)) ? { score: 1 } : null;
  // A later match at a word's start ("dust" in "de_dust") beats the first inside a word.
  for (let i = at; i < lower.length; i++) {
    if (wordStart(lower, i) && lower.startsWith(query, i)) return { score: 1, range: [i, i + query.length] };
  }
  return { score: 2, range: [at, at + query.length] };
}

/** A command for the search, found by its label or one of its `words`. */
type Command = { item: BarItem; label: string; words: readonly string[] };

function commandsOf(view: BarView, picked: readonly string[]): Command[] {
  const commands: Command[] = [];
  const add = (words: readonly string[], item: BarItem) =>
    commands.push({ item: { ...item, group: "commands" }, label: item.label, words });
  const bots = view.players.filter((p) => p.bot).length;
  if (may(view.role, "restart")) {
    add(["restart", "rr", "round", "sv_restart"], {
      id: "restart",
      label: "Restart the round",
      does: run(adminCommand.restart()),
    });
  }
  if (may(view.role, "newgame")) {
    add(["restart map", "map restart", "new game", "fresh", "reset"], {
      id: "newgame",
      label: "Restart the map",
      detail: "Scores, levels and the map timer start over",
      does: run(adminCommand.newGame()),
    });
  }
  if (may(view.role, "vote")) {
    const rest = VOTE_MAPS - picked.length;
    const detail =
      picked.length === 0
        ? `the ${VOTE_MAPS} maps played least lately`
        : `${picked.join(", ")}${rest > 0 ? ` and ${rest} played least lately` : ""}`;
    add(["vote", "votemap", "rtv", "next map", "map vote"], {
      id: "vote",
      label: "Start a map vote",
      detail,
      does: { kind: "run", commands: [adminCommand.vote(picked)], vote: true },
    });
  }
  if (may(view.role, "bots") && view.bots) {
    const now = `${bots} ${bots === 1 ? "bot" : "bots"} now`;
    add(["bots", "add bot", "yapb"], {
      id: "bot-add",
      label: "Add a bot",
      detail: now,
      does: run(adminCommand.bots("add"), true),
    });
    if (bots > 0) {
      add(["bots", "remove bot", "kick bot", "yapb"], {
        id: "bot-remove",
        label: "Remove a bot",
        detail: now,
        does: run(adminCommand.bots("remove"), true),
      });
      add(["bots", "no bots", "kick bots", "yapb"], {
        id: "bot-kick",
        label: "Remove every bot",
        harsh: true,
        does: run(adminCommand.bots("kick")),
      });
    }
  }
  return commands;
}

function searchItems(bar: Bar, view: BarView): BarItem[] {
  const query = bar.query.trim().toLowerCase();
  // `inside`: a match inside a word counts (in names and maps, not commands: "mo" isn't "Remove").
  const found = <T extends { label: string; words?: readonly string[] }>(items: readonly T[], inside = true) =>
    items
      .flatMap((item) => {
        const match = matchOf(item.label, query, item.words);
        return match && (inside || match.score < 2) ? [{ item, match }] : [];
      })
      .sort((a, b) => a.match.score - b.match.score);

  const commands = found(commandsOf(view, bar.picked), false).map(({ item: { item }, match }): BarItem => ({
    ...item,
    match: match.range,
  }));
  const players = found(view.players.map((p) => ({ label: p.name, p }))).map(({ item: { p }, match }): BarItem => ({
    id: `player-${p.index}`,
    label: p.name,
    detail: playerText(p),
    group: "players",
    team: p.team,
    match: match.range,
    does: { kind: "open", level: { kind: "player", index: p.index } },
  }));
  const maps = found(view.maps.map((m) => ({ label: m.name, m }))).map(({ item: { m }, match }): BarItem => ({
    id: `map-${m.name}`,
    label: m.name,
    group: "maps",
    match: match.range,
    detail: bar.picked.includes(m.name) ? `${playedText(m.minutes)} · on the next vote` : playedText(m.minutes),
    does: { kind: "open", level: { kind: "map", name: m.name } },
  }));
  return [...commands, ...players, ...maps];
}

const ROLE_TEXT: Record<"moderator" | "admin", string> = {
  moderator: "Slaps, slays, moves, kicks and bans for up to a day; starts map votes",
  admin: "All that, bans for longer, changes the map, restarts rounds and the map, runs the bots and makes moderators",
};
/** The roles the bar offers to give, in order. */
const GIVEN = ["moderator", "admin"] as const;

function playerItems(view: BarView, p: BarPlayer): BarItem[] {
  if (p.userid === null) return [note("joining", "The server hasn't listed them yet: give it a second.")];
  const { userid } = p;
  const actor = view.role;
  if (p.role !== "none") {
    return may(actor, "revoke", p.role)
      ? [
          {
            id: "revoke",
            key: "R",
            label: `Take their ${p.role} role away`,
            harsh: true,
            does: run(adminCommand.revoke(userid)),
          },
        ]
      : [note("admin", `${p.name} is ${article(p.role)} ${p.role}: admins don't act on each other.`)];
  }
  const items: BarItem[] = [];
  const playing = p.team === "T" || p.team === "CT";
  if (playing && !p.dead && may(actor, "slap"))
    items.push({
      id: "slap",
      key: "S",
      label: "Slap",
      detail: "5 damage and a shove",
      does: run(adminCommand.slap(userid), true),
    });
  if (playing && !p.dead && may(actor, "slay"))
    items.push({ id: "slay", key: "Y", label: "Slay", harsh: true, does: run(adminCommand.slay(userid)) });
  if (may(actor, "team")) {
    if (p.team !== "T")
      items.push({
        id: "team-t",
        key: "T",
        label: "Move to the terrorists",
        team: "T",
        does: run(adminCommand.team(userid, "T")),
      });
    if (p.team !== "CT")
      items.push({
        id: "team-ct",
        key: "C",
        label: "Move to the counter-terrorists",
        team: "CT",
        does: run(adminCommand.team(userid, "CT")),
      });
    if (p.team !== "SPECTATOR")
      items.push({
        id: "team-spec",
        key: "P",
        label: "Move to the spectators",
        does: run(adminCommand.team(userid, "SPEC")),
      });
  }
  // A bot kicked comes straight back while the bots fill the server: Remove a bot, in the search, takes one away.
  if (!p.bot && may(actor, "kick"))
    items.push({ id: "kick", key: "K", label: "Kick", harsh: true, does: run(adminCommand.kick(userid)) });
  if (!p.bot && may(actor, "ban"))
    items.push({
      id: "ban",
      key: "B",
      label: "Ban…",
      harsh: true,
      does: { kind: "open", level: { kind: "ban", index: p.index } },
    });
  if (!p.bot) {
    const roles = GIVEN.filter((role) => mayGrant(actor, role));
    if (roles.length === 1)
      items.push({
        id: "grant",
        key: "A",
        label: `Make ${article(roles[0]!)} ${roles[0]}`,
        detail: ROLE_TEXT[roles[0]!],
        does: run(adminCommand.grant(userid, roles[0]!)),
      });
    else if (roles.length > 1)
      items.push({
        id: "grant",
        key: "A",
        label: "Make an admin…",
        does: { kind: "open", level: { kind: "role", index: p.index } },
      });
  }
  return items;
}

function mapItems(bar: Bar, view: BarView, name: string): BarItem[] {
  const items: BarItem[] = [];
  if (name !== view.map && may(view.role, "map"))
    items.push({ id: "change", key: "C", label: `Change to ${name} now`, does: run(adminCommand.map(name)) });
  if (may(view.role, "vote")) {
    if (bar.picked.includes(name))
      items.push({ id: "unpick", key: "V", label: "Take it off the next vote", does: { kind: "pick", map: name } });
    else if (bar.picked.length >= VOTE_MAPS) items.push(note("full", `The next vote has its ${VOTE_MAPS} maps.`));
    else
      items.push({
        id: "pick",
        key: "V",
        label: "Put it on the next vote",
        detail: `${bar.picked.length} of ${VOTE_MAPS} picked`,
        does: { kind: "pick", map: name },
      });
  }
  if (!items.length) items.push(note("now", "This is the map now."));
  return items;
}

const playerAt = (view: BarView, index: number) => view.players.find((p) => p.index === index);
const gone = note("gone", "They've left the server.");

/** The items on the level on show. */
export function itemsOf(bar: Bar, view: BarView): BarItem[] {
  const level = levelOf(bar);
  switch (level.kind) {
    case "search":
      return searchItems(bar, view);
    case "code": {
      const code = bar.query.replace(/[^A-Za-z0-9-]/g, "");
      return code
        ? [{ id: "redeem", label: `Join the admins with ${code.toUpperCase()}`, does: run(adminCommand.redeem(code)) }]
        : [note("hint", "Got an invite code from the server's owner? Type it here.")];
    }
    case "player": {
      const p = playerAt(view, level.index);
      return p ? playerItems(view, p) : [gone];
    }
    case "ban": {
      const p = playerAt(view, level.index);
      if (!p?.userid) return [gone];
      const { userid } = p;
      return banLengths(view.role).map((b, i) => ({
        id: `ban-${b.minutes}`,
        key: String(i + 1),
        label: b.label,
        harsh: true,
        does: run(adminCommand.ban(userid, b.minutes)),
      }));
    }
    case "role": {
      const p = playerAt(view, level.index);
      if (!p?.userid) return [gone];
      const { userid } = p;
      return GIVEN.filter((role) => mayGrant(view.role, role)).map((role, i) => ({
        id: `role-${role}`,
        key: String(i + 1),
        label: role === "admin" ? "Admin" : "Moderator",
        detail: ROLE_TEXT[role],
        does: run(adminCommand.grant(userid, role)),
      }));
    }
    case "map":
      return mapItems(bar, view, level.name);
  }
}

export type Title = { label: string; detail?: string; team?: TeamName };

/** What the level on show is about, over its items; null for the search and the code box, which show the box. */
export function titleOf(bar: Bar, view: BarView): Title | null {
  const level = levelOf(bar);
  switch (level.kind) {
    case "search":
    case "code":
      return null;
    case "player": {
      const p = playerAt(view, level.index);
      return p ? { label: p.name, detail: playerText(p), team: p.team } : { label: "Player" };
    }
    case "ban":
      return { label: `Ban ${playerAt(view, level.index)?.name ?? "player"}`, detail: "For how long?" };
    case "role":
      return { label: `Make ${playerAt(view, level.index)?.name ?? "player"}…`, detail: "Which role?" };
    case "map":
      return { label: level.name, detail: playedText(view.maps.find((m) => m.name === level.name)?.minutes ?? null) };
  }
}

/** The selection, kept on an item. */
export const selectedOf = (bar: Bar, items: readonly BarItem[]): number =>
  Math.max(0, Math.min(bar.selected, items.length - 1));

const sameLevel = (a: Level, b: Level) => JSON.stringify(a) === JSON.stringify(b);

/** One level up, with the item that opened it chosen; from the bar's own level, it closes. */
export function up(bar: Bar, view: BarView): Bar {
  if (bar.stack.length <= 1) return closed(bar);
  const left = levelOf(bar);
  const next = { ...bar, stack: bar.stack.slice(0, -1), selected: 0 };
  const from = itemsOf(next, view).findIndex((item) => item.does.kind === "open" && sameLevel(item.does.level, left));
  return { ...next, selected: Math.max(0, from) };
}

export const withQuery = (bar: Bar, query: string): Bar => ({ ...bar, query, selected: 0 });

export type BarStep = {
  bar: Bar;
  commands?: readonly string[];
  /** Keep the key from the text box too (preventDefault); otherwise the box types it. */
  take: boolean;
};

/** What choosing an item does. */
export function choose(bar: Bar, item: BarItem | undefined, view: BarView): BarStep {
  const does = item?.does;
  switch (does?.kind) {
    case "open":
      return { bar: { ...bar, stack: [...bar.stack, does.level], selected: 0 }, take: true };
    case "run":
      if (does.stay) return { bar, commands: does.commands, take: true };
      // A vote takes the maps picked for it.
      return { bar: { ...closed(bar), picked: does.vote ? [] : bar.picked }, commands: does.commands, take: true };
    case "pick": {
      const picked = bar.picked.includes(does.map)
        ? bar.picked.filter((m) => m !== does.map)
        : [...bar.picked, does.map];
      return { bar: up({ ...bar, picked }, view), take: true };
    }
    default:
      return { bar, take: true };
  }
}

/** The first item of the next group (or the previous, `step` -1), going round. */
function groupJump(items: readonly BarItem[], selected: number, step: 1 | -1): number {
  const starts = items.flatMap((item, i) => (i === 0 || item.group !== items[i - 1]!.group ? [i] : []));
  if (starts.length < 2) return selected;
  const current = starts.findLastIndex((start) => start <= selected);
  return starts[(current + step + starts.length) % starts.length]!;
}

export type BarKey = {
  code: string;
  key: string;
  shift: boolean;
  /** The text box's caret is at its end. */ caretAtEnd: boolean;
};

/** A key pressed while the bar is open. Keys it doesn't use never reach the game: the bar has the keyboard. */
export function barKey(bar: Bar, input: BarKey, view: BarView): BarStep {
  const items = itemsOf(bar, view);
  const selected = selectedOf(bar, items);
  const box = typing(bar);
  const move = (to: number): BarStep => ({
    bar: items.length ? { ...bar, selected: (to + items.length) % items.length } : bar,
    take: true,
  });
  switch (input.code) {
    case "F2":
    case "Backquote":
      return { bar: closed(bar), take: true };
    case "Escape":
      return box && bar.query ? { bar: withQuery(bar, ""), take: true } : { bar: up(bar, view), take: true };
    case "ArrowDown":
      return move(selected + 1);
    case "ArrowUp":
      return move(selected - 1);
    case "PageDown":
      return move(groupJump(items, selected, 1));
    case "PageUp":
      return move(groupJump(items, selected, -1));
    case "Tab":
      return move(groupJump(items, selected, input.shift ? -1 : 1));
    case "Enter":
    case "NumpadEnter":
      return choose(bar, items[selected], view);
    case "ArrowRight":
      // In the box, → moves the caret until it reaches the end.
      return box && !input.caretAtEnd
        ? { bar, take: false }
        : items[selected]?.does.kind === "open"
          ? choose(bar, items[selected], view)
          : { bar, take: true };
    case "ArrowLeft":
    case "Backspace":
      return box ? { bar, take: false } : { bar: up(bar, view), take: true };
  }
  if (box) return { bar, take: false };
  const digit = digitOf(input.code);
  const key = digit !== null ? String(digit % 10) : input.key.length === 1 ? input.key.toUpperCase() : "";
  const hit = items.find((item) => item.key === key);
  return hit ? choose(bar, hit, view) : { bar, take: true };
}
