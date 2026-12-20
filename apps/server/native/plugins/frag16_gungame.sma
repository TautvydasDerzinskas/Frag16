// GunGame, Frag16 Server's own. Everyone climbs a ladder of weapons (gungame.inc): kills with the level's weapon move a
// player up to the next, a knife kill steals a level from the victim, and a knife kill on the last level wins. Then a
// new race starts on the same map. Players come back a second after they die, as the game library's deathmatch
// settings below make them; nothing can be bought or picked up. The host chooses the kills each gun takes
// (frag16_gg_kills) and whether everyone is an enemy (mp_freeforall), as Frag16 Server writes them to amxx.cfg.
//
// The web HUD (apps/web/lib/game/match/gungame.ts) gets each player's level as StatusValue slots 45 to 53, which CS
// clients ignore. Players on the regular game get the same as a line of HUD text.
#include <amxmodx>
#include <cstrike>
#include <fun>
#include <fakemeta>
#include <hamsandwich>
#include <csx>
#include "gungame.inc"
#include "frag16_spawns.inc"
#include "frag16_weapons.inc"

#define MAXPLAYERS 32
#define TASK_GRENADE 4100
#define TASK_RESTART 4200
// How long the winner shows before the next race.
#define WIN_SECONDS 8.0

enum
{
	SLOT_LEVEL = 45,   // The player's level, 1 to SLOT_LEVELS; 0 before their first spawn.
	SLOT_LEVELS,       // How many levels the ladder has.
	SLOT_KILLS,        // Kills on this level so far.
	SLOT_NEED,         // Kills this level needs.
	SLOT_WEAPON,       // The level's weapon, by CSW_ index.
	SLOT_NEXT,         // The next level's weapon, by CSW_ index; 0 on the last level.
	SLOT_LEADER,       // The leader's player index; 0 for no one.
	SLOT_LEADER_LEVEL,
	SLOT_WINNER,       // The race's winner while it shows; 0 otherwise.
	SLOT_END
}
const SLOTS = SLOT_END - SLOT_LEVEL

// TAB slots 105–136, one per player. Zero clears a slot. The positive short holds three five-bit
// fields: level, its weapon id and zero-based place. Only web HUDs receive these updates.
#define GG_SCORE_BASE 104
new g_SentScores[MAXPLAYERS + 1][MAXPLAYERS + 1]

new g_Level[MAXPLAYERS + 1]
new g_Kills[MAXPLAYERS + 1]
new Float:g_Reached[MAXPLAYERS + 1]
new g_Leader
new g_Winner
// The last value each player was sent, by slot; -1 sends it again.
new g_Sent[MAXPLAYERS + 1][SLOTS]
// What the regular game's line last said (level, kills and the leader's level in one number), and when.
new g_ShownKey[MAXPLAYERS + 1]
new Float:g_ShownAt[MAXPLAYERS + 1]
new g_MsgStatusValue
new g_Sync
new g_GunKills

public plugin_init()
{
	register_plugin("GunGame", "1.0", "Frag16 Server")
	g_MsgStatusValue = get_user_msgid("StatusValue")
	g_Sync = CreateHudSyncObj()
	g_GunKills = create_cvar("frag16_gg_kills", "2", FCVAR_NONE, "The kills each gun level takes; the grenade and the knife take one.", true, 1.0, true, 3.0)
	RegisterHam(Ham_Spawn, "player", "spawned", 1)
	register_event("DeathMsg", "death", "a")
	// Nothing on the floor is for taking: each level's weapon is the only one.
	RegisterHam(Ham_Touch, "weaponbox", "no_pickup")
	RegisterHam(Ham_Touch, "armoury_entity", "no_pickup")
	RegisterHam(Ham_Touch, "weapon_shield", "no_pickup")
	register_clcmd("drop", "no_drop")
	set_task(0.25, "update", 0, "", 0, "b")
}

public plugin_cfg()
{
	// The game library's deathmatch: no round ends, back a second after dying, briefly protected; no bomb, no buying,
	// no weapons on the map, nothing dropped on death; ammo refills on reload.
	set_cvar_string("mp_round_infinite", "1")
	set_cvar_string("mp_forcerespawn", "1")
	set_cvar_string("mp_respawn_immunitytime", "1")
	set_cvar_string("mp_freezetime", "0")
	set_cvar_string("mp_give_player_c4", "0")
	set_cvar_string("mp_buytime", "0")
	set_cvar_string("mp_weapons_allow_map_placed", "0")
	set_cvar_string("mp_weapondrop", "0")
	set_cvar_string("mp_nadedrops", "0")
	set_cvar_string("mp_free_armor", "2")
	set_cvar_string("mp_refill_bpammo_weapons", "3")
	set_cvar_string("mp_t_default_weapons_secondary", "")
	set_cvar_string("mp_ct_default_weapons_secondary", "")
	server_print("[Frag16] GunGame ready")
}

// Each level's weapon is the only one: nothing is for sale, whatever buy time Frag16 Server's Settings tab sends a
// running server.
public CS_OnBuyAttempt(id, item)
{
	return PLUGIN_HANDLED
}

public client_putinserver(id)
{
	reset(id)
}

public client_disconnected(id)
{
	reset(id)
	remove_task(TASK_GRENADE + id)
}

reset(id)
{
	g_Level[id] = 0
	g_Kills[id] = 0
	g_Reached[id] = 0.0
	g_ShownKey[id] = -1
	arrayset(g_SentScores[id], 0, sizeof g_SentScores[])
	arrayset(g_Sent[id], -1, SLOTS)
}

public spawned(id)
{
	if (!is_user_alive(id)) return
	// A client still joining can miss the first update, including the unchanging ladder length.
	// Give each life a complete HUD on the next tick, then send only changes as usual.
	arrayset(g_Sent[id], -1, SLOTS)
	spawn_apart(id)
	// A player's first spawn starts the climb.
	if (g_Level[id] < 1) {
		arrayset(g_SentScores[id], -1, sizeof g_SentScores[])
		g_Level[id] = 1
		g_Reached[id] = get_gametime()
	}
	arm(id)
}

// The knife, and the level's weapon in hand.
arm(id)
{
	strip_user_weapons(id)
	give_item(id, "weapon_knife")
	new level = g_Level[id]
	if (level < 1 || level > GG_LEVELS) return
	if (level < GG_LEVELS) frag16_give(id, GG_LADDER[level - 1])
	engclient_cmd(id, GG_LADDER[level - 1])
}

public death()
{
	new killer = read_data(1), victim = read_data(2)
	if (g_Winner || killer < 1 || killer > MaxClients || killer == victim || !is_user_connected(killer)) return
	if (get_user_team(killer) == get_user_team(victim) && !get_cvar_num("mp_freeforall")) return
	new weapon[24]
	read_data(4, weapon, charsmax(weapon))
	switch (gg_kill(g_Level[killer], g_Kills[killer], g_Level[victim], weapon, get_pcvar_num(g_GunKills))) {
		case GG_LEVEL_UP, GG_STEAL: {
			g_Reached[killer] = get_gametime()
			if (is_user_alive(killer)) arm(killer)
		}
		case GG_WIN: win(killer)
	}
}

// The grenade level gets another grenade once one is thrown.
public grenade_throw(id, grenade, weapon)
{
	if (weapon == CSW_HEGRENADE && is_user_alive(id) && g_Level[id] >= 1 && equal(GG_LADDER[g_Level[id] - 1], "weapon_hegrenade"))
		set_task(1.5, "regrenade", TASK_GRENADE + id)
}

public regrenade(task)
{
	new id = task - TASK_GRENADE
	if (is_user_alive(id) && g_Level[id] >= 1 && equal(GG_LADDER[g_Level[id] - 1], "weapon_hegrenade")) {
		give_item(id, "weapon_hegrenade")
		engclient_cmd(id, "weapon_hegrenade")
	}
}

win(id)
{
	g_Winner = id
	new name[32]
	get_user_name(id, name, charsmax(name))
	client_print(0, print_chat, "[GunGame] %s wins the race! A new one starts in %d seconds.", name, floatround(WIN_SECONDS))
	set_task(WIN_SECONDS, "restart", TASK_RESTART)
}

// A new race: every level, kill count and the winner start over. Players keep their place on the server.
new_race()
{
	for (new id = 1; id <= MaxClients; id++) {
		g_Level[id] = is_user_connected(id) ? 1 : 0
		g_Kills[id] = 0
		g_Reached[id] = get_gametime()
	}
	g_Winner = 0
}

// The admin's "restart the map" (frag16_admin.sma runs sv_restart itself): the race starts over with the scores.
public frag16_new_game()
{
	remove_task(TASK_RESTART)
	new_race()
}

public restart()
{
	new_race()
	// Everyone respawns, and their spawn gives them the first level's weapon. The race starts at once, even if the
	// Settings tab has since sent a freeze time.
	set_cvar_string("mp_freezetime", "0")
	server_cmd("sv_restart 1")
}

public no_pickup(item, toucher)
{
	return (1 <= toucher <= MaxClients) ? HAM_SUPERCEDE : HAM_IGNORED
}

public no_drop(id)
{
	return PLUGIN_HANDLED
}

// Build the standings once per tick. Players keep their level while waiting to respawn.
standings(scores[])
{
	new levels[MAXPLAYERS + 1]
	for (new id = 1; id <= MaxClients; id++) {
		if (!is_user_connected(id) || !g_Level[id]) continue
		new team = get_user_team(id)
		if (team == 1 || team == 2) levels[id] = g_Level[id]
	}
	g_Leader = gg_leader(levels, g_Reached, MaxClients + 1)
	for (new id = 1; id <= MaxClients; id++) {
		if (!levels[id]) continue
		new ahead = 0
		for (new p = 1; p <= MaxClients; p++)
			if (gg_ahead(p, id, levels, g_Reached)) ahead++
		scores[id] = (levels[id] << 10) | (get_weaponid(GG_LADDER[levels[id] - 1]) << 5) | ahead
	}
}

// Sends each player what changed, and shows players without the web HUD their level as text.
public update()
{
	new scores[MAXPLAYERS + 1]
	standings(scores)
	new leaderLevel = g_Leader ? g_Level[g_Leader] : 0
	new guns = get_pcvar_num(g_GunKills)
	for (new id = 1; id <= MaxClients; id++) {
		if (!is_user_connected(id)) continue
		new level = g_Level[id]
		new values[SLOTS]
		values[SLOT_LEVEL - SLOT_LEVEL] = level
		values[SLOT_LEVELS - SLOT_LEVEL] = GG_LEVELS
		values[SLOT_KILLS - SLOT_LEVEL] = g_Kills[id]
		values[SLOT_NEED - SLOT_LEVEL] = level >= 1 ? gg_need(level, guns) : 0
		values[SLOT_WEAPON - SLOT_LEVEL] = level >= 1 ? get_weaponid(GG_LADDER[level - 1]) : 0
		values[SLOT_NEXT - SLOT_LEVEL] = level >= 1 && level < GG_LEVELS ? get_weaponid(GG_LADDER[level]) : 0
		values[SLOT_LEADER - SLOT_LEVEL] = g_Leader
		values[SLOT_LEADER_LEVEL - SLOT_LEVEL] = leaderLevel
		values[SLOT_WINNER - SLOT_LEVEL] = g_Winner
		if (frag16_web_hud(id)) {
			for (new slot = 0; slot < SLOTS; slot++) {
				if (g_Sent[id][slot] == values[slot]) continue
				g_Sent[id][slot] = values[slot]
				frag16_send_slot(id, g_MsgStatusValue, SLOT_LEVEL + slot, values[slot])
			}
			for (new p = 1; p <= MaxClients; p++) {
				if (g_SentScores[id][p] == scores[p]) continue
				g_SentScores[id][p] = scores[p]
				frag16_send_slot(id, g_MsgStatusValue, GG_SCORE_BASE + p, scores[p])
			}
		} else if (level >= 1 && !is_user_bot(id)) {
			show_text(id, level, leaderLevel, guns)
		}
	}
}

// The regular game's line: at once when it changes, and again every few seconds so it stays.
show_text(id, level, leaderLevel, guns)
{
	new key = (leaderLevel * 100 + level) * 100 + g_Kills[id] + g_Leader * 1000000
	new Float:now = get_gametime()
	if (key == g_ShownKey[id] && now - g_ShownAt[id] < 4.0) return
	g_ShownKey[id] = key
	g_ShownAt[id] = now
	new leader[32]
	if (g_Leader) get_user_name(g_Leader, leader, charsmax(leader))
	set_hudmessage(255, 200, 0, 0.02, 0.22, 0, 0.0, 5.0, 0.0, 0.0, -1)
	ShowSyncHudMsg(id, g_Sync, "Level %d of %d :: %s :: %d/%d kills^nLeader: %s (level %d)", level, GG_LEVELS,
		GG_LADDER[level - 1][7], g_Kills[id], gg_need(level, guns), leader, leaderLevel)
}
