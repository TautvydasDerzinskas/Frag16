import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ADMIN_SLOT,
  BADGE_SLOT,
  adminCommand,
  type AdminAction,
  applyAdminSlot,
  BAN_LENGTHS,
  banLengths,
  isAdminSlot,
  LIST_COMMAND,
  type ListDraft,
  may,
  mayGrant,
  MODERATOR_BAN,
  readListLine,
  type Role,
  ROLES,
  VOTE_MAPS,
} from "./admin";
import { adminListListener, replacedByUs } from "./attach";
import { consoleText, PRINT, type TextMsg } from "./chat";
import { apply, initialState } from "./state";
import { MatchStore } from "./store";

const plugins = join(import.meta.dirname, "../../../../server/native/plugins");
const rules = readFileSync(join(plugins, "frag16_admin.inc"), "utf8");
const plugin = readFileSync(join(plugins, "frag16_admin.sma"), "utf8");
const define = (name: string) => Number(new RegExp(`^#define ${name}\\s+(\\d+)`, "m").exec(rules)?.[1]);

/** A line as AMX Mod X prints it to a player's console in CS: the argument of "%s", with two line ends. */
const printed = (text: string): TextMsg => ({ dest: PRINT.console, text: "%s", args: [`${text}\n\n`] });

/** Reads lines as the attach listener does, to the lists the last "end" finished. */
function readAll(lines: readonly string[]): ListDraft | null {
  let draft: ListDraft | null = null;
  let done: ListDraft | null = null;
  for (const line of lines) {
    const read = readListLine(draft, line);
    if (!read) continue;
    draft = read.draft;
    done = read.done ?? done;
  }
  return done;
}

describe("admins: the plugin's numbers and commands", () => {
  it("reads the slot, the roles and the limits as frag16_admin.inc has them", () => {
    expect(define("OA_SLOT")).toBe(ADMIN_SLOT);
    expect(define("OA_BADGES")).toBe(BADGE_SLOT);
    expect(define("OA_VOTE_MAPS")).toBe(VOTE_MAPS);
    expect(define("OA_MODERATOR_BAN")).toBe(MODERATOR_BAN);
    const names = /OA_ROLE_NAMES\[\]\[\] = \{ ([^}]*) \}/
      .exec(rules)?.[1]
      ?.split(",")
      .map((s) => s.trim().replace(/"/g, ""));
    expect(names).toEqual(["", ...ROLES.slice(1)]);
    expect(["OA_NONE", "OA_MODERATOR", "OA_ADMIN", "OA_OWNER"].map(define)).toEqual([0, 1, 2, 3]);
  });

  it("asks only for what the plugin registers", () => {
    const sent = [
      LIST_COMMAND,
      adminCommand.slap(1),
      adminCommand.slay(1),
      adminCommand.team(1, "CT"),
      adminCommand.kick(1),
      adminCommand.ban(1, 30),
      adminCommand.grant(1, "moderator"),
      adminCommand.revoke(1),
      adminCommand.map("de_dust"),
      adminCommand.vote([]),
      adminCommand.restart(),
      adminCommand.newGame(),
      adminCommand.bots("add"),
      adminCommand.redeem("7K2-QX9"),
    ];
    for (const command of sent) expect(plugin, command).toContain(`register_concmd("${command.split(" ")[0]}"`);
    expect(plugin).toContain('"[oa] begin %d %d %s"');
  });

  it("needs the role frag16_admin.inc needs for each action", () => {
    // `case OA_SLAP, OA_SLAY: return OA_MODERATOR` in oa_needs.
    const needs = new Map<AdminAction, Role>();
    for (const [, cases, role] of rules.matchAll(/case ([A-Z_, ]+): return OA_(\w+)/g)) {
      for (const action of cases!.split(",").map((c) => c.trim().replace(/^OA_/, "").toLowerCase()))
        needs.set(action as AdminAction, role!.toLowerCase() as Role);
    }
    needs.delete("list" as AdminAction);
    expect(needs.size).toBe(12);
    for (const [action, role] of needs) {
      const least = ROLES.find((r) => may(r, action, action === "revoke" ? "moderator" : "none"));
      expect(least, action).toBe(role);
    }
  });

  it("lets no one act on an admin, but the owner take a role away", () => {
    expect(may("moderator", "kick")).toBe(true);
    expect(may("moderator", "kick", "moderator")).toBe(false);
    expect(may("owner", "ban", "admin")).toBe(false);
    expect(may("owner", "revoke", "admin")).toBe(true);
    expect(may("owner", "revoke", "owner")).toBe(false);
    expect(may("owner", "revoke", "none")).toBe(false);
    expect(may("admin", "revoke", "moderator")).toBe(false);
    expect(may("none", "kick")).toBe(false);
    expect(may("moderator", "map")).toBe(false);
    expect(may("admin", "map")).toBe(true);
  });

  it("gives roles as oa_may_grant does, and bans for as long as oa_ban_allowed does", () => {
    expect([mayGrant("owner", "admin"), mayGrant("owner", "moderator"), mayGrant("owner", "owner")]).toEqual([
      true,
      true,
      false,
    ]);
    expect([mayGrant("admin", "moderator"), mayGrant("admin", "admin"), mayGrant("moderator", "moderator")]).toEqual([
      true,
      false,
      false,
    ]);
    expect(banLengths("moderator").map((b) => b.minutes)).toEqual([30, 1440]);
    expect(banLengths("admin")).toEqual(BAN_LENGTHS);
    expect(BAN_LENGTHS.map((b) => b.minutes)).toEqual([30, 1440, 10080, 0]);
  });

  it("keeps an invite code to what the plugin reads", () => {
    expect(adminCommand.redeem(" 7k2-qx9 ")).toBe("admin 7k2-qx9");
    expect(adminCommand.redeem('7K2";quit')).toBe("admin 7K2quit");
    expect(adminCommand.vote(["de_dust", "de_nuke"])).toBe("oa_vote de_dust de_nuke");
    expect(adminCommand.vote([])).toBe("oa_vote");
  });
});

describe("admins: the role", () => {
  it("keeps both halves of the public roster separate from local privileges, including signed shorts", () => {
    const store = new MatchStore();
    for (const index of [BADGE_SLOT, BADGE_SLOT + 1]) {
      expect(replacedByUs(store, "StatusValue", Uint8Array.of(index, 1, 128))).toBe(true);
      store.dispatch({ name: "StatusValue", data: { index, value: -32767 } });
    }
    expect(store.get().adminBadges >>> 0).toBe(0x80018001);
    expect(store.get().admin).toBeNull();
    store.dispatch({ name: "StatusValue", data: { index: BADGE_SLOT, value: 0 } });
    expect(store.get().adminBadges >>> 0).toBe(0x80010000);
    store.dispatch({ name: "StatusValue", data: { index: BADGE_SLOT + 1, value: 0 } });
    expect(store.get().adminBadges).toBe(0);
  });

  it("takes the role from slot 44, and keeps it from the game", () => {
    expect(isAdminSlot(ADMIN_SLOT)).toBe(true);
    expect(isAdminSlot(43)).toBe(false);
    const s = apply(initialState(), { name: "StatusValue", data: { index: ADMIN_SLOT, value: 2 } }, 0);
    expect(s.admin).toEqual({ role: "admin", lists: null });
    // The same role again changes nothing.
    expect(apply(s, { name: "StatusValue", data: { index: ADMIN_SLOT, value: 2 } }, 0)).toBe(s);
    // Other slots are the status bar's still.
    expect(apply(s, { name: "StatusValue", data: { index: 1, value: 2 } }, 0).admin).toBe(s.admin);
    expect(replacedByUs(new MatchStore(), "StatusValue", Uint8Array.of(ADMIN_SLOT, 2, 0))).toBe(true);
  });

  it("drops the lists when the role goes, and keeps them when it changes", () => {
    const lists = { bots: true, map: "de_dust2", players: {}, maps: [] };
    expect(applyAdminSlot({ role: "admin", lists }, 1)).toEqual({ role: "moderator", lists });
    expect(applyAdminSlot({ role: "admin", lists }, 0)).toEqual({ role: "none", lists: null });
    // A player without a role on a server with the plugin: not null, so F2 opens the invite code box.
    expect(applyAdminSlot(null, 0)).toEqual({ role: "none", lists: null });
  });
});

describe("admins: the lists", () => {
  it('reads the console line from AMX Mod X\'s "%s" message, or a plain one', () => {
    expect(consoleText(printed("[oa] end"))).toBe("[oa] end");
    expect(consoleText({ dest: PRINT.console, text: "[oa] end\n", args: [] })).toBe("[oa] end");
    expect(consoleText({ dest: PRINT.talk, text: "%s", args: ["[oa] end"] })).toBeNull();
  });

  it("reads players and maps between begin and end", () => {
    const lists = readAll([
      "[oa] begin 2 1 de_dust2",
      "[oa] p 1:12:0:0 3:14:1:0 4:15:0:1",
      "[oa] p 9:20:3:0",
      "[oa] m de_dust2:0 de_aztec:90",
      "[oa] m cs_office:-1",
      "[oa] end",
    ]);
    expect(lists).toEqual({
      role: "admin",
      bots: true,
      map: "de_dust2",
      players: {
        1: { userid: 12, role: "none", bot: false },
        3: { userid: 14, role: "moderator", bot: false },
        4: { userid: 15, role: "none", bot: true },
        9: { userid: 20, role: "owner", bot: false },
      },
      maps: [
        { name: "de_dust2", minutes: 0 },
        { name: "de_aztec", minutes: 90 },
        { name: "cs_office", minutes: null },
      ],
    });
  });

  it("drops what it can't trust: lines before a begin, broken entries, and map names that aren't plain", () => {
    const lists = readAll([
      "[oa] p 5:30:0:0",
      "[oa] m de_old:4",
      "[oa] begin 1 0 de_nuke",
      "[oa] p 0:1:0:0 40:2:0:0 x:3:0:0 6:7:0:0",
      "[oa] m de_x;quit:4 de_ok:5 :6 de_cut:",
      "[oa] end",
    ]);
    expect(lists?.players).toEqual({ 6: { userid: 7, role: "none", bot: false } });
    expect(lists?.maps).toEqual([{ name: "de_ok", minutes: 5 }]);
    expect(readListLine(null, "Moss kicked Viper.")).toBeNull();
  });

  it("takes the plugin's lines into the store and out of the console, and leaves the rest", () => {
    const store = new MatchStore();
    const listen = adminListListener(store);
    expect(listen(printed("[oa] begin 3 0 de_inferno"))).toBe(false);
    expect(listen(printed("[oa] p 2:8:0:0"))).toBe(false);
    // Nothing is stored before the end: a half list would lose players.
    expect(store.get().admin).toBeNull();
    expect(listen(printed("[oa] end"))).toBe(false);
    expect(store.get().admin).toEqual({
      role: "owner",
      lists: { bots: false, map: "de_inferno", players: { 2: { userid: 8, role: "none", bot: false } }, maps: [] },
    });
    expect(listen(printed("To stay an admin on this server, put this line in your game's config"))).toBe(true);
    expect(listen({ dest: PRINT.talk, text: "[oa] end", args: [] })).toBe(true);
  });
});
