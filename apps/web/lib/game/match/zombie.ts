// Zombie Plague, as Frag16 Server's bridge (apps/server/native/zombie_plague/frag16_zp.sma) sends it: the player's role
// and real health, the zombies and humans alive, the countdown, the game mode, the winner, ammo packs and the player
// the mode picked, as StatusValue slots 32 to 41, and to a dead player or a spectator the player they watch, with that
// player's role, health and armour, as slots 57 to 61. CS clients ignore slots from 8 up. Infections arrive as DeathMsg
// with the weapon "infection". A web player joins with "_hud web", so ZP leaves its own notices out for them and this
// HUD draws them (design/zombie-hud.html: meter B, banner D, role tag A; the kill feed is killFeed.ts's). Pure, so it
// is unit tested.
import type { Kill } from "./killFeed";

/** The bridge's slots, as frag16_zp.sma numbers them. */
export const SLOTS = {
  role: 32,
  health: 33,
  maxHealth: 34,
  zombies: 35,
  humans: 36,
  countdown: 37,
  mode: 38,
  winner: 39,
  ammoPacks: 40,
  picked: 41,
  // Slots 42 to 56 are other plugins'.
  watched: 57,
  watchedRole: 58,
  watchedHealth: 59,
  watchedMaxHealth: 60,
  watchedArmor: 61,
  special: 100,
} as const;

export const isZombieSlot = (index: number): boolean =>
  (index >= SLOTS.role && index <= SLOTS.picked) ||
  (index >= SLOTS.watched && index <= SLOTS.watchedArmor) ||
  (index >= SLOTS.special && index < SLOTS.special + 4);

export type ZombieRole = "none" | "human" | "zombie" | "first" | "nemesis" | "survivor";
export type ZombieMode = "infection" | "multi" | "swarm" | "nemesis" | "survivor" | "plague" | "armageddon" | "other";
export type ZombieWinner = "zombies" | "humans" | "no one";

/** By the bridge's numbers. "none" is a dead player or a spectator. */
const ROLES: readonly ZombieRole[] = ["none", "human", "zombie", "first", "nemesis", "survivor"];
/** 1 to 7; the bridge sends any other mode as 99. */
const MODES: readonly ZombieMode[] = ["infection", "multi", "swarm", "nemesis", "survivor", "plague", "armageddon"];
const WINNERS: readonly ZombieWinner[] = ["zombies", "humans", "no one"];

/**
 * The player a dead player or a spectator watches (0 for none), with their role, health, the role's full health and
 * armour. Each is the bridge's last value for its slot: it sends only what changed, so moving to a player with the same
 * role sends no role.
 */
export type ZombieWatched = { player: number; role: ZombieRole; health: number; maxHealth: number; armor: number };

export type Zombie = {
  role: ZombieRole;
  health: number;
  /** The most health seen since the player's role last changed: the role's full amount. */
  maxHealth: number;
  zombies: number;
  humans: number;
  /** Seconds until the mode starts; 0 once it has, or before the round's first count. */
  countdown: number;
  mode: ZombieMode | null;
  /** When the mode started (ms, the reducer's clock), for its banner. */
  modeAt: number | null;
  winner: ZombieWinner | null;
  winnerAt: number | null;
  ammoPacks: number;
  /** The first zombie, the nemesis or the survivor: the player index a one-player mode picked. */
  picked: number | null;
  watched: ZombieWatched;
  /** Two bits per player, eight per short. Older servers only announce the round's pick. */
  special: readonly number[] | null;
};

export const initialZombie = (): Zombie => ({
  role: "none",
  health: 0,
  maxHealth: 0,
  zombies: 0,
  humans: 0,
  countdown: 0,
  mode: null,
  modeAt: null,
  winner: null,
  winnerAt: null,
  ammoPacks: 0,
  picked: null,
  special: null,
  watched: { player: 0, role: "none", health: 0, maxHealth: 0, armor: 0 },
});

export const isZombie = (role: ZombieRole): boolean => role === "zombie" || role === "first" || role === "nemesis";

const WATCHED_KEYS: Readonly<Partial<Record<number, keyof ZombieWatched>>> = {
  [SLOTS.watched]: "player",
  [SLOTS.watchedRole]: "role",
  [SLOTS.watchedHealth]: "health",
  [SLOTS.watchedMaxHealth]: "maxHealth",
  [SLOTS.watchedArmor]: "armor",
};

/** One bridge slot into the state; the same object when nothing changed. */
export function applySlot(zombie: Zombie | null, index: number, value: number, now: number): Zombie {
  const before = zombie ?? initialZombie();
  // The bridge sends 0 to 65535 in a short the message reads as signed.
  const n = value & 0xffff;
  let change: Partial<Zombie>;
  switch (index) {
    case SLOTS.role:
      change = { role: ROLES[n] ?? "none" };
      break;
    case SLOTS.health:
      change = { health: n };
      break;
    case SLOTS.maxHealth:
      change = { maxHealth: n };
      break;
    case SLOTS.zombies:
      change = { zombies: n };
      break;
    case SLOTS.humans:
      change = { humans: n };
      break;
    case SLOTS.countdown:
      change = { countdown: n };
      break;
    case SLOTS.mode: {
      const mode = n === 0 ? null : (MODES[n - 1] ?? "other");
      change = mode === before.mode ? {} : { mode, modeAt: mode === null ? null : now };
      break;
    }
    case SLOTS.winner: {
      const winner = n === 0 ? null : (WINNERS[n - 1] ?? null);
      change = winner === before.winner ? {} : { winner, winnerAt: winner === null ? null : now };
      break;
    }
    case SLOTS.ammoPacks:
      change = { ammoPacks: n };
      break;
    case SLOTS.picked:
      change = { picked: n === 0 ? null : n };
      break;
    default: {
      const group = index - SLOTS.special;
      if (group >= 0 && group < 4) {
        if (before.special?.[group] === n) return before;
        const special = [...(before.special ?? [0, 0, 0, 0])];
        special[group] = n;
        change = { special };
        break;
      }
      const key = WATCHED_KEYS[index];
      if (key === undefined) return before;
      const field = key === "role" ? (ROLES[n] ?? "none") : n;
      change = before.watched[key] === field ? {} : { watched: { ...before.watched, [key]: field } };
    }
  }
  const after = { ...before, ...change };
  return zombie && (Object.keys(change) as (keyof Zombie)[]).every((k) => before[k] === after[k]) ? zombie : after;
}

export const isInfection = (kill: { weapon: string }): boolean => kill.weapon === "infection";

/** The colours the HUD wears: zombie green, human blue, nemesis red, survivor gold, and warning amber. */
export type Tone = "z" | "h" | "nemesis" | "survivor" | "warn";

/** The colour a role wears: the nemesis and the survivor have their own (design/zombie-menus.html, R1). */
export function roleTone(role: ZombieRole): Exclude<Tone, "warn"> {
  if (role === "nemesis" || role === "survivor") return role;
  return isZombie(role) ? "z" : "h";
}

export type BannerIcon = "zombie" | "human" | "virus" | "nemesis" | "survivor";
export type Banner = {
  tone: Tone;
  /** A picture, or the countdown's number. */
  icon: BannerIcon | null;
  big?: string;
  title: string;
  sub: string;
  /** When the banner goes (ms), so the HUD can look again then; null while the state it comes from holds. */
  until: number | null;
  /** A player whose model the banner shows in place of its icon, once it's drawn. */
  portrait?: number;
};

/** How long a mode's or an infection's banner shows, as ZP's own notices do. */
export const BANNER_MS = 5000;
/** The winner shows until the next round's count starts, at most this long. */
export const WINNER_MS = 8000;

const count = (n: number) => n.toLocaleString("en-US");
const plural = (n: number, word: string) => `${count(n)} ${word}${n === 1 ? "" : "s"}`;

const portrait = (index: number | null) => (index === null ? {} : { portrait: index });

function modeBanner(
  z: Zombie,
  me: number | null,
  name: (index: number | null) => string,
  until: number,
): Banner | null {
  const mine = me !== null && z.picked === me;
  const health = count(z.maxHealth || z.health);
  switch (z.mode) {
    case "infection":
      return mine
        ? {
            tone: "z",
            icon: "zombie",
            title: "YOU'RE THE FIRST ZOMBIE",
            sub: `${health} health. Hit humans to infect them.`,
            until,
          }
        : {
            tone: "z",
            icon: "virus",
            title: "THE INFECTION BEGINS",
            sub: `${name(z.picked)} is the first zombie. Keep your distance.`,
            until,
          };
    case "multi":
      return isZombie(z.role)
        ? {
            tone: "z",
            icon: "zombie",
            title: "MULTIPLE INFECTION",
            sub: "You're one of the first zombies. Hit humans to infect them.",
            until,
          }
        : {
            tone: "z",
            icon: "virus",
            title: "MULTIPLE INFECTION",
            sub: "Several players turned at once. Stick together.",
            until,
          };
    case "swarm":
      return {
        tone: "z",
        icon: "zombie",
        title: "SWARM",
        sub: isZombie(z.role)
          ? "Zombies kill instead of infecting this round. Hunt the humans."
          : "Zombies kill instead of infecting this round. Hold out.",
        until,
      };
    case "nemesis":
      return mine
        ? {
            tone: "nemesis",
            icon: "nemesis",
            title: "YOU'RE THE NEMESIS",
            sub: `${health} health. Hunt them all down.`,
            until,
            ...portrait(me),
          }
        : {
            tone: "nemesis",
            icon: "nemesis",
            title: "NEMESIS",
            sub: `${name(z.picked)} is the nemesis. Run.`,
            until,
            ...portrait(z.picked),
          };
    case "survivor":
      return mine
        ? {
            tone: "survivor",
            icon: "survivor",
            title: "YOU'RE THE SURVIVOR",
            sub: `${health} health against every zombie. Hold out.`,
            until,
            ...portrait(me),
          }
        : {
            tone: "survivor",
            icon: "survivor",
            title: "SURVIVOR",
            sub: `${name(z.picked)} is the survivor. Everyone else is a zombie.`,
            until,
            ...portrait(z.picked),
          };
    case "plague":
      return {
        tone: "z",
        icon: "virus",
        title: "PLAGUE",
        sub: "Zombies, a nemesis and a survivor, all at once.",
        until,
      };
    case "armageddon":
      return {
        tone: "z",
        icon: "zombie",
        title: "ARMAGEDDON",
        sub: "Nemeses against survivors, with no infections.",
        until,
      };
    default:
      return null;
  }
}

/**
 * The banner under the meter at `now`, most important first: the round's winner, our own infection, the mode that
 * just started, then the countdown to it.
 */
export function zombieBanner(
  z: Zombie,
  kills: readonly Kill[],
  me: number | null,
  nameOf: (index: number) => string | undefined,
  now: number,
): Banner | null {
  const name = (index: number | null) => (index === null ? undefined : nameOf(index)) ?? "A player";
  if (z.winner && z.winnerAt !== null && now - z.winnerAt < WINNER_MS && z.countdown === 0) {
    const until = z.winnerAt + WINNER_MS;
    if (z.winner === "zombies")
      return { tone: "z", icon: "zombie", title: "ZOMBIES WIN", sub: "The infection reached everyone.", until };
    if (z.winner === "humans")
      return {
        tone: "h",
        icon: "human",
        title: "HUMANS WIN",
        sub: `Not a zombie left standing. ${plural(z.humans, "human")} made it.`,
        until,
      };
    return { tone: "warn", icon: null, title: "NO ONE WINS", sub: "Time ran out with both sides standing.", until };
  }
  const infected =
    me === null ? undefined : kills.findLast((k) => isInfection(k) && k.victim === me && now - k.at < BANNER_MS);
  if (infected) {
    const by = infected.killer === me || infected.killer === 0 ? "The virus" : name(infected.killer);
    return {
      tone: "z",
      icon: "virus",
      title: "YOU'RE INFECTED",
      sub: `${by} got you. Hit the remaining humans.`,
      until: infected.at + BANNER_MS,
    };
  }
  if (z.mode && z.modeAt !== null && now - z.modeAt < BANNER_MS) {
    const banner = modeBanner(z, me, name, z.modeAt + BANNER_MS);
    if (banner) return banner;
  }
  if (z.countdown > 0 && z.mode === null) {
    return {
      tone: "warn",
      icon: null,
      big: String(z.countdown),
      title: z.countdown === 1 ? "SECOND TO INFECTION" : "SECONDS TO INFECTION",
      sub: "One player is about to turn. Spread out.",
      until: null,
    };
  }
  return null;
}

/** What the role tag says. */
export const ROLE_NAMES: Readonly<Record<ZombieRole, string>> = {
  none: "",
  human: "Human",
  zombie: "Zombie",
  first: "First zombie",
  nemesis: "Nemesis",
  survivor: "Survivor",
};
