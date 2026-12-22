// Made-up moments of a match for the HUD preview (/dev/hud): the server messages that bring the HUD to each one,
// so the HUD can be looked at in every state without a game running. Pure, so each moment is tested.
import type { PlayerInfo } from "../engine/players";
import type { View } from "../engine/view";
import { SPEC } from "../engine/spectator";
import { parseAnnouncement } from "./announce";
import { ADMIN_SLOT, BADGE_SLOT, type AdminLists, type Role } from "./admin";
import { type Bar, CLOSED_BAR, openBar, withQuery } from "./adminBar";
import { type ChatDraft } from "./chat";
import type { ChatAudience } from "./chatBox";
import { parseRoundStats, roundResult } from "./roundEnd";
import { centreNotice } from "./notices";
import {
  apply,
  initialState,
  type MatchState,
  watch,
  watchedWar3,
  withAdminLists,
  withAnnouncement,
  withChat,
  withNotice,
  withRoundEnd,
  withXpGain,
} from "./state";
import { WAR3_SCORE_BASE } from "./war3Scores";
import { parseWar3Spec, type War3Award } from "./war3";
import { itemPrice, SHOP_ITEMS } from "./war3Shop";
import { VOTE_KICK_SLOTS } from "./voteKick";
import { SLOTS } from "./zombie";
import { GG_SCORE_BASE } from "./gungameScores";
import { GUNGAME_SLOTS } from "./gungame";
import { CSDM_SLOTS, type Loadout, type LoadoutScreen } from "./csdm";

type Message = Parameters<typeof apply>[1];

export const PREVIEW_ME = 5;
export const PREVIEW_PLAYERS: PlayerInfo[] = [
  {
    index: 3,
    name: "Ghost",
    ping: 40,
    loss: 0,
    me: false,
    spectator: false,
    model: "zombie_source",
    bot: false,
    country: "LT",
  },
  {
    index: PREVIEW_ME,
    name: "Rook",
    ping: 25,
    loss: 0,
    me: true,
    spectator: false,
    model: "gsg9",
    bot: false,
    country: "PL",
  },
  { index: 7, name: "Moss", ping: 60, loss: 0, me: false, spectator: false, model: "sas", bot: false },
  { index: 8, name: "Viper", ping: 35, loss: 0, me: false, spectator: false, model: "leet", bot: false },
];
/** The full teams moment's other 28 players, in the slots left (1 to 32): 16 a side, so each side's count shows. */
const CROWD_T = 15;
/** The last few of them are bots, so the scoreboard shows its robot. */
const CROWD_BOTS = 2;
const CROWD: PlayerInfo[] = Array.from({ length: 32 }, (_, i) => i + 1)
  .filter((index) => !PREVIEW_PLAYERS.some((p) => p.index === index))
  .map((index, i, all) => {
    const bot = i >= all.length - CROWD_BOTS;
    return {
      index,
      name: `Recruit ${i + 1}`,
      ping: bot ? 0 : 30 + i,
      loss: 0,
      me: false,
      spectator: false,
      model: i < CROWD_T ? "terror" : "urban",
      bot,
    };
  });
/** The game's player list in a moment. */
export const previewPlayers = (moment: Moment): PlayerInfo[] =>
  moment === "war3Scoreboard" ||
  moment === "zombieScoreboard" ||
  moment === "gunGameScoreboard" ||
  moment === "csdmScoreboard"
    ? [...PREVIEW_PLAYERS, ...CROWD.slice(0, 4), ...CROWD.slice(-2)]
    : moment === "fullTeams" || moment === "scoreboard" || moment === "csdmFreeForAll"
      ? [...PREVIEW_PLAYERS, ...CROWD]
      : PREVIEW_PLAYERS;

/** The map the preview's radar shows. */
export const PREVIEW_MAP = "de_dust2";
/** The server the radar's TV names between rounds. */
export const PREVIEW_SERVER = "Friday 5v5";
/** The map each moment is on: one without pictures for the radar's survey grid, otherwise PREVIEW_MAP's. */
export const previewMap = (moment: Moment): string => (moment === "radarGrid" ? "de_survey" : PREVIEW_MAP);

/** The camera the preview's radar turns with: in its map's middle, facing north. */
export const PREVIEW_VIEW: View = { x: -400, y: 1100, z: 0, yaw: 90 };

export const MOMENTS = {
  classic: "Classic round",
  inventory: "Inventory · full kit",
  swap: "Inventory · swap guns",
  killFeed: "Kill feed: a team kill, your headshot, a fall",
  fullTeams: "Full teams: 16 a side, some down",
  scoreboard: "TAB scoreboard",
  war3Scoreboard: "War3FT: Frozen Keep scoreboard",
  zombieScoreboard: "Zombie Plague · Field Monitor scoreboard",
  noticeMoney: "Notice: not enough money",
  noticeBuyTime: "Notice: buy time is over",
  noticeFire: "Notice: burst fire",
  noticePlant: "Notice: plant on a bomb site",
  noticeBombDrop: "Notice: a teammate dropped the bomb",
  bomb: "Bomb planted",
  keypadArm: "Keypad: arming the bomb",
  keypadArmLate: "Keypad: arming, 2 s on the round clock",
  keypadKit: "Keypad: defusing with a kit, 12 s on the fuse",
  keypadNoKit: "Keypad: defusing without a kit, 7 s on the fuse",
  keypadWatch: "Keypad: dead, watching a teammate defuse",
  radarGrid: "Radar: a map without a picture",
  bombZone: "Radar: the bomb on a bomb site",
  dead: "Dead, watching a teammate",
  deadBomb: "Dead, watching the C4 carrier",
  deadWait: "Dead: vote kick waits",
  deadWar3: "War3FT: dead, watching a teammate",
  voteKick: "Vote kick: your team votes",
  chat: "War3FT: chat and radio",
  chatBox: "Chat box: saying to the team (U)",
  xpGain: "War3FT: XP for a kill and its headshot",
  levelUp: "War3FT: a level gained",
  xpLost: "War3FT: XP lost for a team kill",
  war3Ultimate: "War3FT: Orc at level 6, ultimate ready",
  war3Skills: "War3FT: choose a skill mid-round",
  war3Hunter: "War3FT: Shadow Hunter, Serpent Ward on H",
  war3Shop: "War3FT: shop 1 in the buy screen (B 9)",
  war3Shop2: "War3FT: shop 2 on its own (=)",
  war3Races: "War3FT: choosing a race",
  radio: "Radio menu (V)",
  multiKill: "Announcer: Multi-Kill",
  monsterKill: "Announcer: Monster-Kill",
  godlike: "Announcer: Godlike",
  holyShit: "Announcer: Holy Shit",
  ludacriss: "Announcer: Ludacriss-Kill, the widest",
  headshot: "Announcer: headshot",
  knife: "Announcer: knife kill",
  lastStanding: "Announcer: last one standing",
  duel: "Announcer: 1 vs 1",
  roundEnd: "Round end: Terrorists win",
  roundDefused: "Round end: bomb defused, after a streak",
  targetBombed: "Round end: target bombed, then the radar's TV",
  countdown: "Zombie: countdown",
  human: "Zombie: human, mid-round",
  first: "Zombie: you're the first zombie",
  infected: "Zombie: you were infected",
  nemesis: "Zombie: someone is the nemesis",
  meNemesis: "Zombie: you're the nemesis",
  survivor: "Zombie: someone is the survivor",
  zombiesWin: "Zombie: zombies win",
  humansWin: "Zombie: humans win",
  zombieWatch: "Zombie: dead, watching a zombie",
  shopMain: "Zombie: main menu (M)",
  shopItems: "Zombie: extra items",
  shopClasses: "Zombie: zombie class",
  shopWeapons: "Zombie: free weapons",
  adminBar: "Admin: command bar (F2)",
  adminFind: "Admin: finding a map",
  adminPlayer: "Admin: a player's actions",
  adminBan: "Admin: how long a ban",
  adminDead: "Admin: dead, the admin menu hint",
  adminSpectate: "Admin: spectating, free camera",
  adminWar3: "Admin: dead on War3FT, vote kick ready",
  adminCode: "Admin: an invite code",
  gunGameScoreboard: "GunGame · Grid scoreboard",
  gunGame: "GunGame: level card, Moss leads",
  gunGameUp: "GunGame: a level gained",
  gunGameKnife: "GunGame: Moss is on the knife",
  gunGameWin: "GunGame: Moss wins the race",
  csdmScoreboard: "CSDM · Dead Heat scoreboard",
  csdmFreeForAll: "CSDM · Dead Heat free for all",
  csdm: "CSDM: just spawned, the quick bar",
  csdmLoadout: "CSDM: the loadout screen (B)",
  csdmDead: "CSDM: dead, back in a second",
} as const;
export type Moment = keyof typeof MOMENTS;

const team = (player: number, t: "T" | "CT"): Message => ({ name: "TeamInfo", data: { player, team: t } });
// The server marks a player dead on the scoreboard as they die (the alive count beside the clock reads it).
const down = (player: number): Message => ({
  name: "ScoreAttrib",
  data: { player, dead: true, bomb: false, vip: false },
});
const slot = (index: number, value: number): Message => ({ name: "StatusValue", data: { index, value } });
const infect = (killer: number, victim: number): Message => ({
  name: "DeathMsg",
  data: { killer, victim, headshot: false, weapon: "infection" },
});

type Zp = {
  role: number;
  health: number;
  max: number;
  zombies: number;
  humans: number;
  countdown?: number;
  mode?: number;
  winner?: number;
  picked?: number;
};
const zp = (z: Zp): Message[] => [
  slot(SLOTS.role, z.role),
  slot(SLOTS.health, z.health),
  slot(SLOTS.maxHealth, z.max),
  slot(SLOTS.zombies, z.zombies),
  slot(SLOTS.humans, z.humans),
  slot(SLOTS.countdown, z.countdown ?? 0),
  slot(SLOTS.winner, z.winner ?? 0),
  slot(SLOTS.ammoPacks, 27),
  slot(SLOTS.picked, z.picked ?? 0),
];

/** Zombie Plague's menus as ZP 5.0.8 and AMX Mod X send them. */
const ZP_MENUS = {
  main:
    "\\yZombie Plague 5.0.8\n\n\\r1.\\w Buy Weapons\n\\r2.\\w Buy Extra Items\n\\r3.\\w Choose Zombie Class\n\\d4. Choose Human Class\n" +
    "\\r5.\\w Unstuck\n\\r6.\\w Help\n\n\\r7.\\w Choose Team\n\n\\d9. Admin Menu\n\n\\r0.\\w Exit",
  items:
    "\\yBuy Extra Items:\\r 1/2\n\n\\r1.\\w Nightvision \\y15 \\w\n\\r2.\\w Napalm Nade \\y10 \\w\n\\r3.\\w Frost Nade \\y10 \\w\n" +
    "\\r4.\\w Flare \\y10 \\w\n\\r5.\\w AWP Magnum Sniper \\y10 \\w\n\\r6.\\w M249 Para Machinegun \\y10 \\w\n\\r7.\\w \\dAntidote 15 \n\n" +
    "\\d8. Back\n\\r9.\\w Next\n\\r0.\\w Exit",
  classes:
    "\\yChoose Zombie Class\\r\n\n\\r1.\\w \\rClassic Zombie \\y=Balanced= \\w\n\\r2.\\w Raptor Zombie \\yHP-- Speed++ Knockback++ \\w\n" +
    "\\r3.\\w Light Zombie \\yHP- Jump+ Knockback+ \\w\n\\r4.\\w Fat Zombie \\yHP++ Speed- Knockback-- \\w\n" +
    "\\r5.\\w Leech Zombie \\yHP- Knockback+ Leech++ \\w\n\\r6.\\w Rage Zombie \\yHP+ Speed+ Radioactivity++ \\w\n\n\\r0.\\w Exit",
  weapons:
    "\\yPrimary Weapon \\r[1-7]\n\n\\r1.\\w IMI Galil\n\\r2.\\w Famas\n\\r3.\\w M4A1 Carbine\n\\r4.\\w AK-47 Kalashnikov\n" +
    "\\r5.\\w SG-552 Commando\n\\r6.\\w Steyr AUG A1\n\\r7.\\w Schmidt Scout\n\n\\r8.\\w Remember Selection \\y[Disabled]\n\n" +
    "\\r9.\\w Next/Back\n\n\\r0.\\w Exit",
};
const showMenu = (text: string): Message => ({ name: "ShowMenu", data: { keys: 0x3ff, time: -1, more: false, text } });

/** War3FT's shop menu (menus.inl MENU_Shopmenu) at an Orc's level 4 prices, and its race menu with XP saved. */
const WAR3_SHOP = (page: 1 | 2): string =>
  `\\yShopmenu ${page}\\R$  Cost\n\n${SHOP_ITEMS[page]
    .map((item, i) => `\\w${i + 1}. ${item.name}\\y\\R${itemPrice(item.cost, 3, 4)}\n`)
    .join("")}\n\\w0. Exit`;
const WAR3_RACES =
  "\\ySelect Race:\\RExperience\n\n" +
  "\\w1. Undead Scourge\\y\\R1240\n\\w2. Human Alliance\\y\\R860\n\\d3. Orcish Horde\\d\\R2250\n" +
  "\\w4. Night Elves of Kalimdor\\y\\R0\n\n\\ySelect Hero\n\n" +
  "\\w5. Blood Mage\\y\\R420\n\\r6. Shadow Hunter\\r\\R0\n\\w7. Warden\\y\\R3100\n" +
  "\\w8. Crypt Lord\\y\\R90\n\\w9. Chameleon\\y\\R0\n\n\\w0. Auto-select";

/** The buy screen each War3FT shop moment opens: shop 1 as its category 9. */
export const previewBuy = (moment: Moment): { open: boolean; first: number | null } | null =>
  moment === "war3Shop" ? { open: true, first: 9 } : null;

/** The report menu (C) with words like the game files' (titles.txt RadioC), which the client reads at run time. */
const RADIO_C =
  '\\yRadio Responses/Reports\\w\n\n1. "Affirmative"\n2. "Enemy spotted"\n3. "Need backup"\n4. "Sector clear"\n' +
  '5. "In position"\n6. "Reporting in"\n7. "She\'s gonna blow!"\n8. "Negative"\n9. "Enemy down"\n\n0. Exit';

const ROLE_NUMBER: Record<Role, number> = { none: 0, moderator: 1, admin: 2, owner: 3 };
const ADMIN_SCORES: Message[] = [
  { name: "ScoreInfo", data: { player: 3, frags: 7, deaths: 4, teamId: 1 } },
  { name: "ScoreInfo", data: { player: 7, frags: 12, deaths: 3, teamId: 2 } },
  { name: "ScoreInfo", data: { player: 8, frags: 3, deaths: 6, teamId: 2 } },
];

/** GunGame's ladder by the game's weapon ids, as gungame.inc orders it. */
const LADDER = [17, 16, 1, 26, 11, 10, 21, 5, 23, 7, 19, 12, 30, 14, 15, 28, 3, 22, 27, 8, 20, 4, 29];
/** GunGame's slots for a moment: our level and kills on it, and the leader. */
const gunGame = (g: { level: number; kills?: number; leaderLevel?: number; winner?: number }): Message[] => [
  slot(GUNGAME_SLOTS.level, g.level),
  slot(GUNGAME_SLOTS.levels, LADDER.length),
  slot(GUNGAME_SLOTS.kills, g.kills ?? 0),
  slot(GUNGAME_SLOTS.need, g.level >= LADDER.length - 1 ? 1 : 2),
  slot(GUNGAME_SLOTS.weapon, LADDER[g.level - 1]!),
  slot(GUNGAME_SLOTS.next, LADDER[g.level] ?? 0),
  slot(GUNGAME_SLOTS.leader, 7),
  slot(GUNGAME_SLOTS.leaderLevel, g.leaderLevel ?? 19),
  slot(GUNGAME_SLOTS.winner, g.winner ?? 0),
];

/** CSDM's guns in the quick bar, and the loadout screen open on the rifles. */
export const PREVIEW_GUNS: Loadout = { primary: "ak47", pistol: "deagle" };
export const previewLoadout = (moment: Moment): LoadoutScreen | null =>
  moment === "csdmLoadout" ? { group: 4, draft: PREVIEW_GUNS } : null;

/** The vote kick's state and value in each dead moment, as the plugin numbers them (votekick.inc). */
const VOTE_KICK_STATES = { dead: [1, 0], deadWait: [3, 192], deadWar3: [2, 2], adminWar3: [1, 0] } as const;
const voteKick = ([state, value]: readonly [number, number]): Message[] => [
  slot(VOTE_KICK_SLOTS.value, value),
  slot(VOTE_KICK_SLOTS.state, state),
];

/** The admin moments with the command bar closed, for the hint that shows how to open it. */
const HINT_MOMENTS: ReadonlySet<Moment> = new Set(["adminDead", "adminSpectate", "adminWar3"]);
/** The admin moments: our role, and what the plugin's lists say (Viper is a bot, Ghost a moderator). */
const ADMIN_MOMENTS: Partial<Record<Moment, Role>> = {
  adminBar: "admin",
  adminFind: "admin",
  adminPlayer: "admin",
  adminBan: "owner",
  adminDead: "admin",
  adminSpectate: "moderator",
  adminWar3: "owner",
  adminCode: "none",
};
const PREVIEW_MAPS = [
  "de_dust2",
  "de_inferno",
  "de_nuke",
  "de_train",
  "de_aztec",
  "de_cbble",
  "de_chateau",
  "de_dust",
  "de_prodigy",
  "de_storm",
  "de_survivor",
  "de_vertigo",
  "de_piranesi",
  "de_torn",
  "cs_office",
  "cs_italy",
  "cs_assault",
  "cs_militia",
  "cs_backalley",
  "cs_estate",
  "cs_havana",
  "as_oilrig",
  "awp_dust",
  "fy_iceworld",
  "aim_map",
  "zm_dust_world",
];
const PREVIEW_LISTS: AdminLists = {
  bots: true,
  map: "de_dust2",
  players: {
    3: { userid: 31, role: "moderator", bot: false },
    [PREVIEW_ME]: { userid: 35, role: "admin", bot: false },
    7: { userid: 37, role: "none", bot: false },
    8: { userid: 38, role: "none", bot: true },
  },
  maps: PREVIEW_MAPS.map((name, i) => ({ name, minutes: i === 0 ? 0 : i % 7 === 3 ? null : i * 173 })),
};

/** The command bar each admin moment shows; null where it's closed. */
export function previewBar(moment: Moment): Bar | null {
  const role = ADMIN_MOMENTS[moment];
  if (role === undefined || HINT_MOMENTS.has(moment)) return null;
  const bar = { ...openBar(CLOSED_BAR, role), picked: moment === "adminBar" ? ["de_nuke"] : [] };
  switch (moment) {
    case "adminFind":
      return withQuery(bar, "dust");
    case "adminPlayer":
      return { ...bar, stack: [...bar.stack, { kind: "player", index: 7 }] };
    case "adminBan":
      return { ...bar, stack: [...bar.stack, { kind: "player", index: 7 }, { kind: "ban", index: 7 }], selected: 1 };
    case "adminCode":
      return withQuery(bar, "7K2-");
    default:
      return bar;
  }
}

/** The bomb planted ahead of the preview's camera, a little to its right, on the radar. */
const PLANTED: Message = { name: "BombDrop", data: { x: 300, y: 1900, z: 0, planted: true } };

/** Each moment as [messages long past, messages just now]: the mode started a while ago, or just now. */
function script(moment: Moment): [Message[], Message[]] {
  const base: Message[] = [
    team(3, "T"),
    team(7, "CT"),
    team(8, "CT"),
    { name: "TeamScore", data: { team: "T", score: 3 } },
    { name: "TeamScore", data: { team: "CT", score: 2 } },
    { name: "RoundTime", data: { seconds: 112 } },
    { name: "Health", data: { health: 100 } },
    { name: "Battery", data: { armor: 100 } },
    { name: "Money", data: { money: 3250 } },
    // Our teammates on the radar: Moss ahead and right, Viper behind and left on the floor above.
    { name: "Radar", data: { player: 7, x: 300, y: 2000, z: 0 } },
    { name: "Radar", data: { player: 8, x: -1700, y: 600, z: 220 } },
  ];
  const human = team(PREVIEW_ME, "CT");
  const zombie = team(PREVIEW_ME, "T");
  switch (moment) {
    case "inventory":
    case "swap": {
      const swap = moment === "swap";
      const weapons = [
        [swap ? 22 : 19, swap ? 4 : 10, swap ? 90 : 60],
        [swap ? 26 : 16, swap ? 8 : 6, swap ? 35 : 24],
        [4, 12, 1],
        [25, 11, 2],
        [9, 13, 1],
      ] as const;
      const kit: Message[] = weapons.flatMap(([weapon, ammo, count], i): Message[] => [
        { name: "WeaponList", data: { weapon, ammo, name: "", slot: i < 2 ? i : 3 } },
        { name: "AmmoX", data: { ammo, count } },
      ]);
      return [
        [
          ...base,
          human,
          ...kit,
          { name: "CurWeapon", data: { weapon: weapons[swap ? 1 : 0][0], active: true, clip: swap ? 7 : 30 } },
        ],
        [],
      ];
    }
    case "classic":
    case "chatBox":
    case "radarGrid":
      return [[...base, human, { name: "StatusIcon", data: { status: 1, icon: "buyzone" } }], []];
    case "bombZone":
      // The carrier's bomb icon flashes (2) in a bomb zone.
      return [[...base, zombie, { name: "StatusIcon", data: { status: 2, icon: "c4" } }], []];
    case "killFeed":
      // Viper shoots Moss, a teammate; we take Ghost with a headshot; Viper falls to his death.
      return [
        [...base, human],
        [
          { name: "DeathMsg", data: { killer: 8, victim: 7, headshot: false, weapon: "m4a1" } },
          down(7),
          { name: "DeathMsg", data: { killer: PREVIEW_ME, victim: 3, headshot: true, weapon: "deagle" } },
          down(3),
          { name: "DeathMsg", data: { killer: 0, victim: 8, headshot: false, weapon: "worldspawn" } },
          down(8),
        ],
      ];
    case "ludacriss":
      // Beside the kill that made it, in the feed: the widest announcement against the feed's widest kind of row.
      return [
        [...base, human],
        [{ name: "DeathMsg", data: { killer: 8, victim: 3, headshot: true, weapon: "m4a1" } }, down(3)],
      ];
    case "zombieScoreboard":
    case "war3Scoreboard":
      return [
        [
          ...base,
          human,
          slot(BADGE_SLOT, 1 << 2),
          ...(moment === "zombieScoreboard"
            ? [
                ...zp({ role: 5, health: 1200, max: 1800, zombies: 4, humans: 4 }),
                slot(SLOTS.mode, 6),
                // Ghost (3) is a nemesis and Rook (5) is a survivor.
                slot(SLOTS.special, (2 << 4) | (3 << 8)),
              ]
            : [{ name: "StatusText" as const, data: { line: 0, text: "Orc Level: 7   XP: 2460/3200 " } }]),
          ...previewPlayers(moment).flatMap(({ index }, i): Message[] => {
            const side = i === 0 || (i >= 4 && i < 8) ? "T" : "CT";
            return [
              team(index, side),
              ...(moment === "war3Scoreboard"
                ? [slot(WAR3_SCORE_BASE + index, [0x1a, 0x37, 0x46, 0x69, 0x25, 0x57, 0x73, 0x84, 0x90, 0][i]!)]
                : []),
              {
                name: "ScoreInfo",
                data: { player: index, frags: 23 - i * 2, deaths: 8 + i, teamId: side === "T" ? 1 : 2 },
              },
            ];
          }),
          down(7),
          down(CROWD[3]!.index),
        ],
        [],
      ];
    case "scoreboard":
    case "fullTeams":
      // 16 a side: five Terrorists down and two Counter-Terrorists.
      return [
        [
          ...base,
          human,
          slot(BADGE_SLOT, 1 << 2),
          ...CROWD.map((p, i) => team(p.index, i < CROWD_T ? "T" : "CT")),
          ...[0, 2, 4, 6, 8, CROWD_T + 1, CROWD_T + 3].map((i) => down(CROWD[i]!.index)),
        ],
        [],
      ];
    case "noticeMoney":
    case "noticeBuyTime":
    case "noticeFire":
      return [[...base, human, { name: "StatusIcon", data: { status: 1, icon: "buyzone" } }], []];
    case "noticePlant":
      return [[...base, zombie, { name: "StatusIcon", data: { status: 1, icon: "c4" } }], []];
    case "noticeBombDrop":
      return [[...base, zombie], []];
    case "multiKill":
    case "monsterKill":
    case "godlike":
    case "holyShit":
    case "headshot":
    case "knife":
    case "lastStanding":
    case "duel":
      // Ghost (T) and Moss (CT) mid-round; the announcement itself comes from SHOUTS.
      return [[...base, human], []];
    // The round's end from ROUND_ENDS, the score with it; the bomb planted a while ago, then defused or blown.
    case "roundEnd":
      return [[...base, human], [{ name: "TeamScore", data: { team: "T", score: 4 } }]];
    case "roundDefused":
      return [
        [...base, human, PLANTED],
        [
          { name: "BombPickup", data: {} },
          { name: "TeamScore", data: { team: "CT", score: 3 } },
        ],
      ];
    case "targetBombed":
      return [
        [...base, zombie, PLANTED],
        [
          { name: "BombPickup", data: {} },
          { name: "TeamScore", data: { team: "T", score: 4 } },
        ],
      ];
    case "adminBar":
    case "adminFind":
    case "adminPlayer":
    case "adminBan":
    case "adminCode":
      return [[...base, human, ...ADMIN_SCORES, slot(ADMIN_SLOT, ROLE_NUMBER[ADMIN_MOMENTS[moment]!])], []];
    case "adminSpectate":
      return [
        [
          ...base,
          { name: "TeamInfo", data: { player: PREVIEW_ME, team: "SPECTATOR" } },
          ...ADMIN_SCORES,
          slot(ADMIN_SLOT, ROLE_NUMBER.moderator),
        ],
        [],
      ];
    case "adminDead":
      return [
        [...base, human, ...ADMIN_SCORES, slot(ADMIN_SLOT, 2)],
        [
          { name: "DeathMsg", data: { killer: 3, victim: PREVIEW_ME, headshot: true, weapon: "ak47" } },
          { name: "SpecHealth2", data: { health: 100, player: 7 } },
          { name: "SpecHealth", data: { health: 64 } },
          ...voteKick([1, 0]),
        ],
      ];
    case "gunGameScoreboard":
      return [
        [
          ...base,
          human,
          slot(BADGE_SLOT, 1 << 2),
          ...gunGame({ level: 16, kills: 1, leaderLevel: 23 }),
          ...previewPlayers(moment).flatMap(({ index }, i): Message[] => {
            const rank = [1, 3, 0, 2, 4, 5, 6, 7, 8, 9][i]!;
            const level = [23, 21, 19, 16, 15, 14, 12, 10, 9, 7][rank]!;
            return [
              team(index, i % 2 ? "CT" : "T"),
              slot(GG_SCORE_BASE + index, (level << 10) | (LADDER[level - 1]! << 5) | rank),
              {
                name: "ScoreInfo",
                data: { player: index, frags: level * 2 - 1, deaths: 11 + i, teamId: i % 2 ? 2 : 1 },
              },
            ];
          }),
          down(8),
        ],
        [],
      ];
    case "gunGame":
      return [[...base, human, ...ADMIN_SCORES, ...gunGame({ level: 16, kills: 1 })], []];
    case "gunGameUp":
      return [[...base, human, ...ADMIN_SCORES, ...gunGame({ level: 15, kills: 1 })], gunGame({ level: 16 })];
    case "gunGameKnife":
      return [
        [...base, human, ...ADMIN_SCORES, ...gunGame({ level: 16, kills: 1, leaderLevel: 22 })],
        [slot(GUNGAME_SLOTS.leaderLevel, LADDER.length)],
      ];
    case "gunGameWin":
      return [
        [...base, human, ...ADMIN_SCORES, ...gunGame({ level: 16, kills: 1, leaderLevel: LADDER.length })],
        [slot(GUNGAME_SLOTS.winner, 7)],
      ];
    case "csdmScoreboard":
    case "csdmFreeForAll":
      return [
        [
          ...base,
          slot(CSDM_SLOTS.freeForAll, moment === "csdmFreeForAll" ? 1 : 0),
          slot(BADGE_SLOT, 1 << 2),
          ...previewPlayers(moment).flatMap(({ index }, i): Message[] => [
            team(index, i % 2 ? "CT" : "T"),
            {
              name: "ScoreInfo",
              data: {
                player: index,
                frags: [45, 38, 48, 41][i] ?? 40 - i,
                deaths: 15 + (i % 17),
                teamId: i % 2 ? 2 : 1,
              },
            },
          ]),
        ],
        [],
      ];
    case "csdm":
    case "csdmLoadout":
      // Back just now, protected for a moment, after two lives.
      return [
        [...base, human, ...ADMIN_SCORES, slot(CSDM_SLOTS.spawn, 2)],
        [slot(CSDM_SLOTS.spawn, 3), slot(CSDM_SLOTS.protect, 1)],
      ];
    case "csdmDead":
      return [
        [...base, human, ...ADMIN_SCORES, slot(CSDM_SLOTS.spawn, 2)],
        [
          { name: "DeathMsg", data: { killer: 3, victim: PREVIEW_ME, headshot: true, weapon: "ak47" } },
          down(PREVIEW_ME),
          { name: "SpecHealth2", data: { health: 100, player: 7 } },
          slot(CSDM_SLOTS.respawn, 1),
        ],
      ];
    case "deadBomb":
      return [
        [...base, team(PREVIEW_ME, "T"), team(7, "T"), down(PREVIEW_ME)],
        [
          { name: "ScoreAttrib", data: { player: 7, dead: false, bomb: true, vip: false } },
          { name: "SpecHealth2", data: { health: 64, player: 7 } },
          { name: "StatusIcon", data: { status: 1, icon: "c4" } },
        ],
      ];
    case "dead":
    case "deadWait":
    case "deadWar3":
    case "adminWar3":
      // Ghost got us; the camera moved to Moss, who has taken a hit since. The vote kick is ready, waits a few
      // minutes after our last one, or needs kills.
      return [
        [...base, human, ...(moment === "adminWar3" ? [slot(ADMIN_SLOT, ROLE_NUMBER.owner)] : [])],
        [
          { name: "DeathMsg", data: { killer: 3, victim: PREVIEW_ME, headshot: true, weapon: "ak47" } },
          down(PREVIEW_ME),
          { name: "SpecHealth2", data: { health: 100, player: 7 } },
          { name: "SpecHealth", data: { health: 64 } },
          ...voteKick(VOTE_KICK_STATES[moment]),
        ],
      ];
    case "voteKick":
      // Alive, as most of a team is when a teammate starts a vote: the plugin's menu, 1 yes or 2 no, for 30 seconds.
      return [
        [...base, human],
        [
          {
            name: "ShowMenu",
            data: {
              keys: 0b11,
              time: 30,
              more: false,
              text: "\\yKick Viper off the team?\n\\w\n\\r1.\\w Yes\n\\r2.\\w No\n",
            },
          },
        ],
      ];
    case "chat":
    case "xpGain":
    case "levelUp":
    case "xpLost":
      return [
        [
          ...base,
          human,
          { name: "StatusIcon", data: { status: 1, icon: "buyzone" } },
          { name: "StatusText", data: { line: 0, text: "Undead Level: 3   XP: 420/600 Claw and Ring[2]" } },
        ],
        [],
      ];
    case "war3Skills":
      return [
        [
          ...base,
          human,
          { name: "StatusText", data: { line: 0, text: "Human Level: 6   XP: 1840/2250 " } },
          { name: "Health", data: { health: 64 } },
          { name: "CurWeapon", data: { active: true, weapon: 28, clip: 23 } },
          { name: "WeaponList", data: { name: "weapon_ak47", weapon: 28, ammo: 2, slot: 0 } },
          { name: "AmmoX", data: { ammo: 2, count: 90 } },
          showMenu(
            "\\ySelect Skill:\\w\n\n1. Invisibility Level 3\\w\n2. Devotion Aura Level 2\\w\n3. Bash Level 3\\w\n4. Ultimate: Teleport\\w\n\n0. Cancel",
          ),
        ],
        [],
      ];
    case "war3Ultimate":
    case "war3Shop":
    case "war3Shop2":
    case "war3Races":
    case "war3Hunter": {
      const status =
        moment === "war3Hunter"
          ? "Shadow Hunter Level: 4   XP: 640/1000 Boots"
          : moment === "war3Ultimate"
            ? "Orc Level: 6   XP: 1840/2250 Claw and Ring[3]"
            : "Orc Level: 4   XP: 640/1000 Claw";
      const menu =
        moment === "war3Shop"
          ? [showMenu(WAR3_SHOP(1))]
          : moment === "war3Shop2"
            ? [showMenu(WAR3_SHOP(2))]
            : moment === "war3Races"
              ? [showMenu(WAR3_RACES)]
              : [];
      return [
        [
          ...base,
          human,
          { name: "StatusIcon", data: { status: 1, icon: "buyzone" } },
          { name: "StatusText", data: { line: 0, text: status } },
          ...(moment === "war3Ultimate"
            ? [{ name: "StatusIcon", data: { status: 1, icon: "dmg_shock" } } as const]
            : []),
          ...menu,
        ],
        [],
      ];
    }
    case "radio":
      return [
        [
          ...base,
          human,
          { name: "ShowMenu", data: { keys: 0x3ff, time: -1, more: false, text: "#RadioC", words: RADIO_C } },
        ],
        [],
      ];
    case "bomb":
      // Planted just now, with the fuse Frag16 Server's rules plugin sends (mp_c4timer 45).
      return [
        [...base, human],
        [
          { name: "BombDrop", data: { x: 1200, y: 2400, z: 0, planted: true } },
          { name: "RoundTime", data: { seconds: 45 } },
        ],
      ];
    case "keypadArm":
      // In a bomb zone with the bomb, arming just now.
      return [
        [...base, zombie, { name: "StatusIcon", data: { status: 2, icon: "c4" } }],
        [{ name: "BarTime", data: { seconds: 3 } }],
      ];
    case "keypadArmLate":
      return [
        [...base, zombie, { name: "StatusIcon", data: { status: 2, icon: "c4" } }],
        [
          { name: "RoundTime", data: { seconds: 2 } },
          { name: "BarTime", data: { seconds: 3 } },
        ],
      ];
    case "keypadKit":
    case "keypadNoKit": {
      // The bomb went down a while ago: the fuse has 12 seconds left, or 7.
      const kit = moment === "keypadKit";
      return [
        [...base, human, ...(kit ? [{ name: "StatusIcon", data: { status: 1, icon: "defuser" } } as const] : [])],
        [
          { name: "BombDrop", data: { x: 1200, y: 2400, z: 0, planted: true } },
          { name: "RoundTime", data: { seconds: kit ? 12 : 7 } },
          { name: "BarTime", data: { seconds: kit ? 5 : 10 } },
        ],
      ];
    }
    case "keypadWatch":
      // Watching Moss in first person as he defuses without a kit, four of his ten seconds gone.
      return [
        [...base, human, down(PREVIEW_ME)],
        [
          { name: "BombDrop", data: { x: 1200, y: 2400, z: 0, planted: true } },
          { name: "RoundTime", data: { seconds: 20 } },
          { name: "BarTime2", data: { seconds: 10, percent: 40 } },
        ],
      ];
    case "countdown":
      return [[...base, human, ...zp({ role: 1, health: 100, max: 100, zombies: 0, humans: 10, countdown: 8 })], []];
    case "human":
      return [
        [...base, human, slot(SLOTS.mode, 1), ...zp({ role: 1, health: 76, max: 100, zombies: 4, humans: 6 })],
        [infect(3, 8), infect(3, 7)],
      ];
    case "first":
      return [
        [...base, zombie],
        [slot(SLOTS.mode, 1), ...zp({ role: 3, health: 3600, max: 3600, zombies: 1, humans: 9, picked: PREVIEW_ME })],
      ];
    case "infected":
      return [
        [...base, zombie, slot(SLOTS.mode, 1), ...zp({ role: 2, health: 1800, max: 1800, zombies: 5, humans: 5 })],
        [infect(3, PREVIEW_ME), infect(8, 7)],
      ];
    case "nemesis":
      return [
        [...base, human],
        [slot(SLOTS.mode, 4), ...zp({ role: 1, health: 100, max: 100, zombies: 1, humans: 9, picked: 3 })],
      ];
    case "meNemesis":
      return [
        [...base, zombie],
        [slot(SLOTS.mode, 4), ...zp({ role: 4, health: 12000, max: 12000, zombies: 1, humans: 9, picked: PREVIEW_ME })],
      ];
    case "survivor":
      return [
        [...base, zombie],
        [slot(SLOTS.mode, 5), ...zp({ role: 2, health: 1800, max: 1800, zombies: 9, humans: 1, picked: 7 })],
      ];
    case "shopMain":
      return [
        [
          ...base,
          human,
          slot(SLOTS.mode, 1),
          ...zp({ role: 1, health: 100, max: 100, zombies: 3, humans: 7 }),
          showMenu(ZP_MENUS.main),
        ],
        [],
      ];
    case "shopItems":
      return [
        [
          ...base,
          human,
          slot(SLOTS.mode, 1),
          ...zp({ role: 1, health: 100, max: 100, zombies: 3, humans: 7 }),
          showMenu(ZP_MENUS.items),
        ],
        [],
      ];
    case "shopClasses":
      return [
        [
          ...base,
          zombie,
          slot(SLOTS.mode, 1),
          ...zp({ role: 2, health: 1800, max: 1800, zombies: 4, humans: 6 }),
          showMenu(ZP_MENUS.classes),
        ],
        [],
      ];
    case "shopWeapons":
      return [
        [
          ...base,
          human,
          ...zp({ role: 1, health: 100, max: 100, zombies: 0, humans: 10, countdown: 9 }),
          showMenu(ZP_MENUS.weapons),
        ],
        [],
      ];
    case "zombiesWin":
      return [
        [...base, zombie, slot(SLOTS.mode, 1)],
        [...zp({ role: 2, health: 1210, max: 1800, zombies: 10, humans: 0, winner: 1 })],
      ];
    case "humansWin":
      return [
        [...base, human, slot(SLOTS.mode, 1)],
        [...zp({ role: 1, health: 54, max: 100, zombies: 0, humans: 3, winner: 2 })],
      ];
    case "zombieWatch":
      // Infected and killed, we watch Moss, a zombie who has taken a few hits since.
      return [
        [
          ...base,
          zombie,
          team(7, "T"),
          slot(SLOTS.mode, 1),
          ...zp({ role: 0, health: 0, max: 0, zombies: 4, humans: 5 }),
        ],
        [
          down(PREVIEW_ME),
          slot(SLOTS.watched, 7),
          slot(SLOTS.watchedRole, 2),
          slot(SLOTS.watchedHealth, 1240),
          slot(SLOTS.watchedMaxHealth, 1800),
        ],
      ];
  }
}

/** Ultimate Sounds' HUD text for each announcer moment, as the plugin sends it (announce.ts reads it). */
const SHOUTS: Partial<Record<Moment, string>> = {
  multiKill: "Moss: Multi-Kill!",
  monsterKill: "Ghost: Monster-Kill!",
  godlike: "Moss: Godlike!",
  holyShit: "Ghost: Holy Shit!",
  ludacriss: "Viper: Ludacriss-Kill",
  headshot: "::HEADSHOT::\nYou Owned Ghost !!",
  knife: "Moss caught Ghost by surprise!",
  lastStanding: "3 T vs 1 CT | It's up to Moss with 42 HP",
  duel: "Moss (42 hp) vs. Ghost (73 hp)",
  roundDefused: "Moss: Monster-Kill!",
};

/** StatsX's round-end block as it sends it (statsx.sma, English), with the made-up round's numbers. */
const STATSX =
  "Most damage done by: Moss\n5 hit(s) / 312 dmg -- 62.00% eff. / 38.46% acc.\n" +
  "Best score: Ghost\n3 kill(s) / 2 hs -- 71.43% eff. / 45.00% acc.\n\n\n" +
  "TERRORIST 4 / 58.33% eff. / 31.25% acc.\nCT 2 / 41.67% eff. / 27.12% acc.\nTotal: 6 kill(s) / 3 hs -- 22 Hits / 71 shot(s)\n";

/** The game's centre message that ends the round, and StatsX's block, for each round-end moment. */
const ROUND_ENDS: Partial<Record<Moment, [token: string, stats: string]>> = {
  roundEnd: ["#Terrorists_Win", STATSX],
  roundDefused: ["#Bomb_Defused", STATSX.replace("Best score: Ghost", "Best score: Moss")],
  targetBombed: ["#Target_Bombed", STATSX],
};

/** Chat and radio as they come in during a round: teammates, the other team, a plugin's line (chat.ts). */
const CHAT: ChatDraft[] = [
  { sender: 8, name: "Koala", team: "CT", tags: ["radio"], spans: [{ text: "Fire in the hole!", tone: "plain" }] },
  { sender: 7, name: "Moss", team: "CT", tags: [], spans: [{ text: "two long, one is hurt", tone: "plain" }] },
  { sender: 3, name: "Ghost", team: "T", tags: [], spans: [{ text: "who has the bomb lol", tone: "plain" }] },
  { sender: 0, name: "", team: null, tags: [], spans: [{ text: "You're on a streak of 4!", tone: "plain" }] },
  { sender: 8, name: "Koala", team: "CT", tags: ["team"], spans: [{ text: "saving, I have the AWP", tone: "plain" }] },
];

/** The match state at `now` for a moment. */
/** War3FT's XP lines (and level-up) each War3FT moment gets, a moment apart as they come. */
const XP_GAINS: Partial<Record<Moment, readonly (War3Award | "level")[]>> = {
  xpGain: [
    { xp: 25, reason: "Kill" },
    { xp: 10, reason: "Headshot" },
  ],
  levelUp: [{ xp: 25, reason: "Kill" }, "level"],
  xpLost: [{ xp: -40, reason: "Team kill" }],
};

/** The game's centre notices, as the server sends them: a token and its arguments (TextMsg to the centre). */
const NOTICES: Partial<Record<Moment, [token: string, args: string[]]>> = {
  noticeMoney: ["#Not_Enough_Money", []],
  noticeBuyTime: ["#Cant_buy", ["45"]],
  noticeFire: ["#Switch_To_BurstFire", []],
  noticePlant: ["#C4_Plant_At_Bomb_Spot", []],
  noticeBombDrop: ["#Game_bomb_drop", ["Ghost"]],
};

export function previewState(moment: Moment, now: number): MatchState {
  const [past, recent] = script(moment);
  const state = past.reduce((s, m) => apply(s, m, now - 60_000), initialState());
  // The camera is read from the client, not sent: the dead watch Moss in first person; War3FT notes his race.
  const dead =
    moment === "dead" ||
    moment === "deadBomb" ||
    moment === "deadWait" ||
    moment === "deadWar3" ||
    moment === "adminDead" ||
    moment === "adminWar3" ||
    moment === "keypadWatch" ||
    moment === "zombieWatch";
  const camera = dead
    ? watch(state, { mode: SPEC.inEye, target: 7 })
    : moment === "adminSpectate"
      ? watch(state, { mode: SPEC.roaming, target: 0 })
      : state;
  const note = parseWar3Spec(
    "Night Elf Level: 6   XP: 1840/2400\nItem: Claw and Ring x2\nCurrent Health: 64\nArmor: 100",
  );
  const noted = (moment === "deadWar3" || moment === "adminWar3") && note ? watchedWar3(camera, 7, note) : camera;
  const listed =
    ADMIN_MOMENTS[moment] && ADMIN_MOMENTS[moment] !== "none"
      ? withAdminLists(noted, { ...PREVIEW_LISTS, role: ADMIN_MOMENTS[moment]! })
      : noted;
  const played = recent.reduce((s, m) => apply(s, m, now), listed);
  if (moment === "inventory" || moment === "swap") {
    // These two scripts list only the weapons carried, plus the knife which needs no ammo.
    const ids = Object.keys(played.ammo.byWeapon).map(Number);
    return { ...played, weaponBits: ids.reduce((bits, id) => bits | (1 << id), 1 << 29) };
  }
  const shout = SHOUTS[moment] && parseAnnouncement(SHOUTS[moment]);
  const shouted = shout
    ? withAnnouncement(played, shout, now)
    : moment === "bomb"
      ? withAnnouncement(played, { kind: "bomb" }, now)
      : played;
  const [token, statsText] = ROUND_ENDS[moment] ?? [];
  const result = token ? roundResult(token) : null;
  const stats = statsText ? parseRoundStats(statsText) : null;
  if (result && stats) return withRoundEnd(withRoundEnd(shouted, { result }, now), { stats }, now);
  if (shouted !== played) return shouted;
  const [text, args] = NOTICES[moment] ?? [];
  const notice = text ? centreNotice(text, args) : null;
  if (notice) return withNotice(played, notice, now);
  const gains = XP_GAINS[moment];
  if (gains) return gains.reduce((s, part) => withXpGain(s, part, now), played);
  // With the chat box open, the lines stay up however old: these were said a while ago.
  const ago = moment === "chatBox" ? 20_000 : 0;
  return moment === "chat" || moment === "chatBox"
    ? CHAT.reduce((s, line, i) => withChat(s, line, now - ago - (CHAT.length - i) * 900), played)
    : played;
}

/** The chat box each chat box moment shows open, half typed; null where it's closed. */
export const previewChatBox = (moment: Moment): { audience: ChatAudience; text: string } | null =>
  moment === "chatBox" ? { audience: "team", text: "rush B, I have the bomb" } : null;

export const isMoment = (value: string | undefined): value is Moment =>
  value !== undefined && Object.hasOwn(MOMENTS, value);

/**
 * The game picture the preview draws on: the page's own stand-in, or a screen's size in CSS pixels, shown smaller to
 * fit, so the HUD grows as it does on that screen (lib/game/hudSize.ts).
 */
export type Picture = "fit" | "phone" | "hd" | "fullHd" | "uhd";
export type PictureSize = { label: string; width?: number; height?: number };
export const PICTURES: Readonly<Record<Picture, PictureSize>> = {
  fit: { label: "Fit the page" },
  phone: { label: "Phone, 844 × 390", width: 844, height: 390 },
  hd: { label: "1280 × 720", width: 1280, height: 720 },
  fullHd: { label: "1920 × 1080", width: 1920, height: 1080 },
  uhd: { label: "3840 × 2160", width: 3840, height: 2160 },
};

export const isPicture = (value: string | undefined): value is Picture =>
  value !== undefined && Object.hasOwn(PICTURES, value);
