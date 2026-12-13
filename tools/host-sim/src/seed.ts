import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { Pool } from "@outpost/db";
import { newId } from "@outpost/protocol";

export type SimHost = { hostId: string; token: string };
export type SimWorld = { accounts: string[]; hosts: SimHost[] };

const NAMES =
  "kebab_ninja Mira 0xDEAD slow_reload dust_runner flashbang_fred nade_queen eco_round pistol_pete awp_annie knife_kid camper_cat rush_b ct_spawn bombsite_bob smoke_sam molly_moe peek_pat clutch_cleo spray_ray".split(
    " ",
  );
const CLANS: [string, string][] = [
  ["NVX", "Nightvision"],
  ["LNT", "Late Night Train"],
  ["OSP", "Old School"],
  ["AIM", "Aim Lab Rats"],
  ["RTR", "Retro Rangers"],
  ["BLT", "Baltic Five"],
  ["HSO", "Headshots Only"],
  ["ECO", "Eco Warriors"],
  ["DFS", "Defuse Squad"],
  ["CMP", "Campers United"],
  ["FLS", "Flash Mob"],
  ["KNF", "Knife Party"],
];

/** Idempotent: creates sim accounts, clans and hosts once, then reuses them (tokens kept in a local file). */
export async function seed(pool: Pool, file: string, hostCount: number, accountCount: number): Promise<SimWorld> {
  if (existsSync(file)) {
    const world = JSON.parse(readFileSync(file, "utf8")) as SimWorld;
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM hosts WHERE id = ANY($1)", [
      world.hosts.map((h) => h.hostId),
    ]);
    if (rows[0].n === world.hosts.length && world.hosts.length >= hostCount) return world;
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const owner = newId("usr");
    await client.query("INSERT INTO accounts (id, email, password_hash, nick) VALUES ($1, $2, '!', $3)", [
      owner,
      `${owner}@sim.invalid`,
      `sim_owner_${owner.slice(-4)}`,
    ]);

    const accounts: string[] = [];
    for (let i = 0; i < accountCount; i++) {
      const id = newId("usr");
      const nick = `${NAMES[i % NAMES.length]}${i >= NAMES.length ? `_${i}` : ""}`.slice(0, 24);
      const r = await client.query(
        "INSERT INTO accounts (id, email, password_hash, nick) VALUES ($1, $2, '!', $3) ON CONFLICT DO NOTHING RETURNING id",
        [id, `${id}@sim.invalid`, nick],
      );
      if (r.rowCount) accounts.push(id);
    }

    // About 60% of players in clans, ~20 per clan (cap is 50).
    const inClans = accounts.slice(0, Math.floor(accounts.length * 0.6));
    for (let c = 0; c < CLANS.length; c++) {
      const members = inClans.filter((_, i) => i % CLANS.length === c);
      if (!members.length) continue;
      const [tag, name] = CLANS[c]!;
      const clanId = newId("cln");
      const ins = await client.query(
        "INSERT INTO clans (id, tag, name, join_policy, founder_id, member_count) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING RETURNING id",
        [clanId, tag, name, c % 3 === 0 ? "public" : "invite", members[0], members.length],
      );
      if (!ins.rowCount) continue;
      await client.query(
        `INSERT INTO clan_members (clan_id, account_id, role)
         SELECT $1, a, CASE WHEN o = 1 THEN 'founder' WHEN o <= 3 THEN 'admin' ELSE 'member' END::clan_role
         FROM unnest($2::text[]) WITH ORDINALITY AS t(a, o)`,
        [clanId, members],
      );
    }

    const hosts: SimHost[] = [];
    for (let h = 0; h < hostCount; h++) {
      const token = `oph_${randomBytes(24).toString("base64url")}`;
      const hostId = newId("hst");
      await client.query("INSERT INTO hosts (id, account_id, name, token_hash) VALUES ($1, $2, $3, $4)", [
        hostId,
        owner,
        `sim-host-${h + 1}`,
        createHash("sha256").update(token).digest("hex"),
      ]);
      hosts.push({ hostId, token });
    }
    await client.query("COMMIT");
    const world = { accounts, hosts };
    writeFileSync(file, JSON.stringify(world, null, 2));
    return world;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
