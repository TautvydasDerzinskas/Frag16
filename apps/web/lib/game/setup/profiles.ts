// Player profiles (design/play-profiles.html): several people playing from one browser, each with a nickname, an
// avatar, their own setup (setup.ts) and, for servers whose host made them an admin by name and password, that
// password. The model, its Zod schemas and the rules a profile follows; profileStore.ts keeps them. Pure, so it is
// unit tested.
import { z } from "zod";
import { defaultSetup, parseSetup, type PlaySetup, storedSetup } from "./setup";
import { frag16Spray } from "./sprays";

/** As many as the picker shows without scrolling, and well inside the browser's storage with a picture spray each. */
export const MAX_PROFILES = 8;

/** The tiles an avatar sits on: Retro Panel's accents, all light enough for the dark ink drawn on them. */
export const AVATAR_COLOURS = [
  { id: "sand", name: "Sand", hex: "#c4b550" },
  { id: "sky", name: "Sky", hex: "#8fb6e0" },
  { id: "rust", name: "Rust", hex: "#d4623f" },
  { id: "moss", name: "Moss", hex: "#a9c76c" },
  { id: "amber", name: "Amber", hex: "#dca44c" },
  { id: "lilac", name: "Lilac", hex: "#a99ad6" },
  { id: "rose", name: "Rose", hex: "#e39ab0" },
  { id: "stone", name: "Stone", hex: "#a3ad99" },
] as const;
export type AvatarColour = (typeof AVATAR_COLOURS)[number]["id"];
const COLOUR_IDS = AVATAR_COLOURS.map((c) => c.id) as [AvatarColour, ...AvatarColour[]];

/**
 * What a profile looks like in the picker and the window: its initials, or one of Frag16's sprays (sprays.ts), on a
 * coloured tile. Only this browser shows it; the server and the other players see the name and the spray.
 */
export const Avatar = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("initials"), colour: z.enum(COLOUR_IDS) }),
  z.object({
    kind: z.literal("art"),
    art: z.string().refine((id) => frag16Spray(id) !== undefined),
    colour: z.enum(COLOUR_IDS),
  }),
]);
export type Avatar = z.infer<typeof Avatar>;

/**
 * A password the game sends as `setinfo _pw "..."`, as Frag16 Server's Settings › Admins takes them
 * (apps/server/src/main/admins.ts checkPassword): 4 to 32 characters, none of them a quote, a backslash or a control
 * character, which a console command or the userinfo string can't hold.
 */
export function passwordProblem(password: string): string | undefined {
  if (password.length < 4 || password.length > 32) return "Use 4 to 32 characters.";
  if (/["\\\p{Cc}]/u.test(password)) return "No quotes or backslashes.";
  return undefined;
}

/**
 * The profile's admin password, for servers whose host added the profile's name as an admin with it (frag16_admin's
 * "Name and password" admins): none; kept in this browser and sent at every join; or asked for at each Play and never
 * kept, for a shared computer.
 */
export const Password = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }),
  z.object({ kind: z.literal("saved"), value: z.string().refine((value) => passwordProblem(value) === undefined) }),
  z.object({ kind: z.literal("ask") }),
]);
export type Password = z.infer<typeof Password>;

export const NO_PASSWORD: Password = { kind: "none" };

export type PlayerProfile = {
  /** Letters, digits, "-" and "_": it names the profile's keys in the browser's storage. */
  id: string;
  avatar: Avatar;
  /** The profile's own setup; its name is the profile's nickname. */
  setup: PlaySetup;
  password: Password;
  /** When it was made and when it last played, in milliseconds: the picker's order, and a new tab's first guess. */
  created: number;
  used: number;
};

export const PROFILE_ID = /^[A-Za-z0-9_-]{1,32}$/;
const ID_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** A new profile's ID: random, so two tabs making a profile at once never pick the same one. */
export function newProfileId(bytes: (n: number) => Uint8Array = random): string {
  return Array.from(bytes(12), (b) => ID_LETTERS[b & 63]).join("");
}

/** Up to two letters or digits for an initials avatar: a word's first, or the first two words' firsts. */
export function initials(name: string): string {
  const words = name
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => [...word][0]!.toUpperCase());
  return words.slice(0, 2).join("") || [...name.trim()][0] || "?";
}

/** The first tile colour no other profile has, so each one's avatar stands apart; the first when all are taken. */
export function freeColour(profiles: readonly PlayerProfile[]): AvatarColour {
  const used = new Set(profiles.map((p) => p.avatar.colour));
  return AVATAR_COLOURS.find((c) => !used.has(c.id))?.id ?? AVATAR_COLOURS[0].id;
}

/** Whether another profile goes by `name` already: the server tells players apart by name, without case. */
export function nameTaken(profiles: readonly PlayerProfile[], name: string, except?: string): boolean {
  const wanted = name.trim().toLowerCase();
  return profiles.some((p) => p.id !== except && p.setup.name.trim().toLowerCase() === wanted);
}

/** A new profile: initials on a colour of its own, the default setup (or `setup`, copied), and no password. */
export function newProfile(
  id: string,
  name: string,
  others: readonly PlayerProfile[],
  now: number,
  setup?: PlaySetup,
): PlayerProfile {
  return {
    id,
    avatar: { kind: "initials", colour: freeColour(others) },
    // Copy gameplay settings without opting another player into sharing their country.
    setup: setup ? { ...setup, name, flag: "hidden" } : defaultSetup(name),
    password: NO_PASSWORD,
    created: now,
    used: now,
  };
}

/**
 * The password to send as `_pw` when this profile joins: the kept one, or the one typed at Play for a profile that
 * asks. Nothing when there is none, or what was typed can't be one.
 */
export function joinPassword(profile: PlayerProfile, typed?: string): string | undefined {
  if (profile.password.kind === "saved") return profile.password.value;
  if (profile.password.kind === "ask" && typed !== undefined && passwordProblem(typed) === undefined) return typed;
  return undefined;
}

// What a profile looks like in storage. The ID is the key it is kept under, not part of it. Each part falls back on
// its own, so one stale part doesn't lose the rest.
const Stored = z.object({
  v: z.literal(1),
  name: z.string().max(64).catch("Player"),
  avatar: Avatar.optional().catch(undefined),
  setup: z.unknown(),
  password: Password.catch(NO_PASSWORD),
  created: z.number().int().nonnegative().catch(0),
  used: z.number().int().nonnegative().catch(0),
});

/** A profile kept under `id`, read back; undefined when it isn't one. */
export function parseProfile(id: string, raw: unknown): PlayerProfile | undefined {
  if (!PROFILE_ID.test(id)) return undefined;
  const parsed = Stored.safeParse(raw);
  if (!parsed.success) return undefined;
  const { name, avatar, setup, password, created, used } = parsed.data;
  return {
    id,
    avatar: avatar ?? { kind: "initials", colour: AVATAR_COLOURS[0].id },
    setup: parseSetup(setup, name),
    password,
    created,
    used,
  };
}

/** A profile as kept: its name beside the setup, which keeps everything else. */
export function serializeProfile(profile: PlayerProfile): string {
  const { avatar, setup, password, created, used } = profile;
  return JSON.stringify({ v: 1, name: setup.name, avatar, setup: storedSetup(setup), password, created, used });
}

/** The picker's order: as they were made. */
export const byCreated = (a: PlayerProfile, b: PlayerProfile): number =>
  a.created - b.created || a.id.localeCompare(b.id);
