import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const stamp = (name: string) => ts(name).notNull().defaultNow();
const created = () => stamp("created_at");

/* ── Accounts and sessions ─────────────────────────────────────────────── */

export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(), // usr_…
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    /** In-game name. Case-insensitively unique; see checkNick() in @frag16/protocol. */
    nick: varchar("nick", { length: 24 }).notNull(),
    nickChangedAt: ts("nick_changed_at"),
    createdAt: created(),
  },
  (t) => [
    uniqueIndex("accounts_email_lower").on(sql`lower(${t.email})`),
    uniqueIndex("accounts_nick_lower").on(sql`lower(${t.nick})`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    /** SHA-256 of the cookie token, hex. The token itself is never stored. */
    id: text("id").primaryKey(),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    createdAt: created(),
    expiresAt: ts("expires_at").notNull(),
    userAgent: text("user_agent"),
  },
  (t) => [index("sessions_account").on(t.accountId)],
);

/* ── Clans ─────────────────────────────────────────────────────────────── */

export const clanJoinPolicy = pgEnum("clan_join_policy", ["public", "invite"]);
export const clanRole = pgEnum("clan_role", ["founder", "admin", "member"]);

export const clans = pgTable(
  "clans",
  {
    id: text("id").primaryKey(), // cln_…
    tag: varchar("tag", { length: 6 }).notNull(),
    name: varchar("name", { length: 32 }).notNull(),
    description: text("description").notNull().default(""),
    joinPolicy: clanJoinPolicy("join_policy").notNull().default("invite"),
    founderId: text("founder_id")
      .notNull()
      .references(() => accounts.id),
    /** Kept in step with clan_members inside the same transaction; the 50 cap is enforced on it. */
    memberCount: integer("member_count").notNull().default(1),
    createdAt: created(),
  },
  (t) => [
    uniqueIndex("clans_tag_lower").on(sql`lower(${t.tag})`),
    uniqueIndex("clans_name_lower").on(sql`lower(${t.name})`),
    check("clans_member_cap", sql`${t.memberCount} between 0 and 50`),
  ],
);

export const clanMembers = pgTable(
  "clan_members",
  {
    clanId: text("clan_id")
      .notNull()
      .references(() => clans.id, { onDelete: "cascade" }),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    role: clanRole("role").notNull().default("member"),
    joinedAt: created(),
  },
  (t) => [
    primaryKey({ columns: [t.clanId, t.accountId] }),
    // One clan per account: round stats are credited to the player's current clan.
    uniqueIndex("clan_members_one_clan").on(t.accountId),
  ],
);

export const clanInvites = pgTable(
  "clan_invites",
  {
    clanId: text("clan_id")
      .notNull()
      .references(() => clans.id, { onDelete: "cascade" }),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    invitedBy: text("invited_by").references(() => accounts.id, { onDelete: "set null" }),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.clanId, t.accountId] }), index("clan_invites_account").on(t.accountId)],
);

/* ── Friends ───────────────────────────────────────────────────────────── */

export const friendRequests = pgTable(
  "friend_requests",
  {
    fromId: text("from_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    toId: text("to_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.fromId, t.toId] }), index("friend_requests_to").on(t.toId)],
);

/** One row per friendship, stored with a < b so each pair exists once. */
export const friendships = pgTable(
  "friendships",
  {
    a: text("a")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    b: text("b")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    since: created(),
  },
  (t) => [
    primaryKey({ columns: [t.a, t.b] }),
    index("friendships_b").on(t.b),
    check("friendships_order", sql`${t.a} < ${t.b}`),
  ],
);

/* ── Chat ──────────────────────────────────────────────────────────────── */

export const roomVisibility = pgEnum("room_visibility", ["public", "private"]);
export const roomRole = pgEnum("room_role", ["owner", "member"]);

export const chatRooms = pgTable(
  "chat_rooms",
  {
    id: text("id").primaryKey(), // room_…
    name: varchar("name", { length: 48 }).notNull(),
    ownerId: text("owner_id").references(() => accounts.id, { onDelete: "set null" }),
    visibility: roomVisibility("visibility").notNull().default("public"),
    /** Clan rooms are always private and open to every member of the clan. */
    clanId: text("clan_id").references(() => clans.id, { onDelete: "cascade" }),
    createdAt: created(),
    lastMessageAt: ts("last_message_at"),
  },
  (t) => [
    uniqueIndex("chat_rooms_clan").on(t.clanId),
    check("chat_rooms_clan_private", sql`${t.clanId} is null or ${t.visibility} = 'private'`),
  ],
);

export const chatMembers = pgTable(
  "chat_members",
  {
    roomId: text("room_id")
      .notNull()
      .references(() => chatRooms.id, { onDelete: "cascade" }),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    role: roomRole("role").notNull().default("member"),
    joinedAt: created(),
    lastReadId: bigint("last_read_id", { mode: "number" }),
  },
  (t) => [primaryKey({ columns: [t.roomId, t.accountId] }), index("chat_members_account").on(t.accountId)],
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    roomId: text("room_id")
      .notNull()
      .references(() => chatRooms.id, { onDelete: "cascade" }),
    accountId: text("account_id").references(() => accounts.id, { onDelete: "set null" }),
    body: varchar("body", { length: 500 }).notNull(),
    createdAt: created(),
  },
  (t) => [index("chat_messages_room").on(t.roomId, t.id)],
);

/* ── Hosts (Frag16 Server installs) and game servers ────────────────────────── */

export const hosts = pgTable(
  "hosts",
  {
    id: text("id").primaryKey(), // hst_…
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 64 }).notNull(),
    /** SHA-256 of the bearer token, hex. */
    tokenHash: text("token_hash").notNull(),
    createdAt: created(),
    lastSeenAt: ts("last_seen_at"),
    revokedAt: ts("revoked_at"),
  },
  (t) => [uniqueIndex("hosts_token").on(t.tokenHash), index("hosts_account").on(t.accountId)],
);

export const gameServers = pgTable(
  "game_servers",
  {
    id: text("id").primaryKey(), // srv_…
    hostId: text("host_id")
      .notNull()
      .references(() => hosts.id, { onDelete: "cascade" }),
    profileId: varchar("profile_id", { length: 64 }).notNull(),
    name: varchar("name", { length: 64 }).notNull(),
    gamePort: integer("game_port").notNull(),
    bridgePort: integer("bridge_port"),
    slots: integer("slots").notNull(),
    region: varchar("region", { length: 32 }),
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    password: boolean("password").notNull().default(false),
    appVersion: varchar("app_version", { length: 32 }),
    createdAt: created(),
    updatedAt: stamp("updated_at"),
    lastOnlineAt: ts("last_online_at"),
    /** Set by moderation; delisted servers are refused by the gateway. */
    delistedAt: ts("delisted_at"),
  },
  (t) => [uniqueIndex("game_servers_host_profile").on(t.hostId, t.profileId)],
);

export const serverFavorites = pgTable(
  "server_favorites",
  {
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    serverId: text("server_id")
      .notNull()
      .references(() => gameServers.id, { onDelete: "cascade" }),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.serverId] })],
);

/* ── Round stats ───────────────────────────────────────────────────────── */

/**
 * Idempotency keys for round reports. A report is applied only if its key is new, in the same
 * transaction as the stat upserts, so replays from Frag16 Server's disk spool never double count.
 * Keys older than LIMITS.roundMaxAgeMs are pruned. Raw reports live in the monthly-partitioned
 * round_reports table, created by a hand-written migration (drizzle-kit cannot express partitions).
 */
export const roundKeys = pgTable(
  "round_keys",
  {
    serverId: text("server_id").notNull(),
    sessionId: text("session_id").notNull(),
    seq: integer("seq").notNull(),
    receivedAt: stamp("received_at"),
  },
  (t) => [primaryKey({ columns: [t.serverId, t.sessionId, t.seq] }), index("round_keys_received").on(t.receivedAt)],
);

const statColumns = () => ({
  /** 'all' or a UTC month, 'YYYY-MM'. */
  period: varchar("period", { length: 7 }).notNull(),
  rounds: integer("rounds").notNull().default(0),
  wins: integer("wins").notNull().default(0),
  kills: integer("kills").notNull().default(0),
  deaths: integer("deaths").notNull().default(0),
  headshots: integer("headshots").notNull().default(0),
  damage: bigint("damage", { mode: "number" }).notNull().default(0),
  plants: integer("plants").notNull().default(0),
  defuses: integer("defuses").notNull().default(0),
  points: bigint("points", { mode: "number" }).notNull().default(0),
  updatedAt: stamp("updated_at"),
});

export const playerStats = pgTable(
  "player_stats",
  {
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    ...statColumns(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.period] }), index("player_stats_rank").on(t.period, t.points.desc())],
);

export const clanStats = pgTable(
  "clan_stats",
  {
    clanId: text("clan_id")
      .notNull()
      .references(() => clans.id, { onDelete: "cascade" }),
    ...statColumns(),
  },
  (t) => [primaryKey({ columns: [t.clanId, t.period] }), index("clan_stats_rank").on(t.period, t.points.desc())],
);
