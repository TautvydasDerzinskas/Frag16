// CSDM (deathmatch), Frag16 Server's own. No rounds: players come back a second after they die, protected for two
// seconds, with free guns of their choice, full armour and grenades, as the game library's deathmatch settings below
// and this plugin make it. No bomb, no buying. The host chooses whether everyone is an enemy (mp_freeforall), as Frag16
// Server writes it to amxx.cfg; then players come back at spawns away from the others (frag16_spawns.inc).
//
// The web HUD (apps/web/lib/game/match/csdm.ts) picks the guns on its own screen and sends them with
// "csdm_guns <primary> <pistol>" (csdm.inc's names, "-" for none); it gets each spawn, the protection and the wait to
// come back as StatusValue slots 54 to 56 and the scoreboard mode in 137. Players on the regular game pick from menus at
// spawn instead, and "/guns" opens them again.
#include <amxmodx>
#include <cstrike>
#include <fun>
#include <fakemeta>
#include <hamsandwich>
#include "csdm.inc"
#include "frag16_spawns.inc"
#include "frag16_weapons.inc"

#define MAXPLAYERS 32
#define TASK_PROTECT 4200
#define TASK_MODE 4300
// Immediately after GunGame's 32 scoreboard slots.
#define SLOT_FREE_FOR_ALL 137
// Seconds of protection after a spawn, the wait to come back, and how long after a spawn new guns replace the old.
#define PROTECT_SECONDS 2.0
#define RESPAWN_SECONDS 1
#define CHANGE_SECONDS 10.0

enum
{
	SLOT_SPAWN = 54,  // Counts the player's spawns: each new value is a spawn, for the HUD's quick bar.
	SLOT_PROTECT,     // 1 while the player is protected after a spawn.
	SLOT_RESPAWN      // Seconds until the player comes back, sent when they die; 0 once alive.
}

new g_Primary[MAXPLAYERS + 1]
new g_Pistol[MAXPLAYERS + 1]
// The primary weapon picked in the regular game's menu, until the pistol is.
new g_Picked[MAXPLAYERS + 1]
// For the regular game: the guns were chosen, and whether to ask again at the next spawn.
new bool:g_Chosen[MAXPLAYERS + 1]
new bool:g_Ask[MAXPLAYERS + 1]
new bool:g_Protected[MAXPLAYERS + 1]
new g_Spawns[MAXPLAYERS + 1]
new Float:g_SpawnedAt[MAXPLAYERS + 1]
new g_MsgStatusValue

public plugin_init()
{
	register_plugin("CSDM", "1.0", "Frag16 Server")
	g_MsgStatusValue = get_user_msgid("StatusValue")
	RegisterHam(Ham_Spawn, "player", "spawned", 1)
	RegisterHam(Ham_Killed, "player", "killed", 1)
	register_forward(FM_CmdStart, "cmd_start")
	register_clcmd("csdm_guns", "cmd_guns")
	register_clcmd("say /guns", "cmd_menu")
	register_clcmd("say_team /guns", "cmd_menu")
}

public plugin_cfg()
{
	// The game library's deathmatch: no round ends, back a second after dying, protected until the first shot or two
	// seconds; no bomb, no buying, no weapons on the map; full armour; ammo refills on reload.
	set_cvar_string("mp_round_infinite", "1")
	set_cvar_num("mp_forcerespawn", RESPAWN_SECONDS)
	set_cvar_float("mp_respawn_immunitytime", PROTECT_SECONDS)
	set_cvar_string("mp_respawn_immunity_force_unset", "2")
	set_cvar_string("mp_freezetime", "0")
	set_cvar_string("mp_give_player_c4", "0")
	set_cvar_string("mp_buytime", "0")
	set_cvar_num("mp_nadedrops", 0)
	set_cvar_string("mp_weapons_allow_map_placed", "0")
	set_cvar_string("mp_item_staytime", "10")
	set_cvar_string("mp_free_armor", "2")
	set_cvar_string("mp_refill_bpammo_weapons", "3")
	server_print("[Frag16] CSDM ready")
}

// The guns are free: nothing is for sale, whatever buy time Frag16 Server's Settings tab sends a running server.
public CS_OnBuyAttempt(id, item)
{
	return PLUGIN_HANDLED
}

public client_putinserver(id)
{
	g_Primary[id] = -1
	g_Pistol[id] = -1
	g_Chosen[id] = false
	g_Ask[id] = true
	g_Protected[id] = false
	g_Spawns[id] = 0
	// Spectators may never spawn. Wait until the client has finished joining.
	set_task(1.0, "send_mode", TASK_MODE + id)
}

public send_mode(task)
{
	new id = task - TASK_MODE
	if (is_user_connected(id) && frag16_web_hud(id)) send(id, SLOT_FREE_FOR_ALL, get_cvar_num("mp_freeforall"))
}

public client_disconnected(id)
{
	remove_task(TASK_MODE + id)
	remove_task(TASK_PROTECT + id)
}

public spawned(id)
{
	if (!is_user_alive(id)) return
	spawn_apart(id)
	g_SpawnedAt[id] = get_gametime()
	g_Spawns[id] = (g_Spawns[id] + 1) % 32768
	g_Protected[id] = true
	remove_task(TASK_PROTECT + id)
	set_task(PROTECT_SECONDS, "unprotect", TASK_PROTECT + id)
	// Bots take new guns each time, unless they chose some.
	if (is_user_bot(id) && !g_Chosen[id]) {
		g_Primary[id] = random(sizeof(DM_PRIMARY))
		g_Pistol[id] = random(sizeof(DM_PISTOL))
	}
	arm(id)
	if (frag16_web_hud(id)) {
		send(id, SLOT_FREE_FOR_ALL, get_cvar_num("mp_freeforall"))
		send(id, SLOT_RESPAWN, 0)
		send(id, SLOT_PROTECT, 1)
		send(id, SLOT_SPAWN, g_Spawns[id])
	} else if (!is_user_bot(id) && (!g_Chosen[id] || g_Ask[id])) {
		show_choice(id)
	}
}

public killed(id)
{
	if (frag16_web_hud(id)) send(id, SLOT_RESPAWN, RESPAWN_SECONDS)
	unprotect(TASK_PROTECT + id)
}

public unprotect(task)
{
	new id = task - TASK_PROTECT
	remove_task(task)
	if (!g_Protected[id]) return
	g_Protected[id] = false
	if (is_user_connected(id) && frag16_web_hud(id)) send(id, SLOT_PROTECT, 0)
}

// Firing ends the protection, as mp_respawn_immunity_force_unset 2 does in the game.
public cmd_start(id, uc)
{
	if (g_Protected[id] && (get_uc(uc, UC_Buttons) & IN_ATTACK)) unprotect(TASK_PROTECT + id)
}

// The knife, the chosen pistol (or the team's own), the chosen primary in hand, and a grenade and two flashbangs.
arm(id)
{
	strip_user_weapons(id)
	give_item(id, "weapon_knife")
	new name[24]
	if (g_Pistol[id] >= 0) formatex(name, charsmax(name), "weapon_%s", DM_PISTOL[g_Pistol[id]])
	else copy(name, charsmax(name), cs_get_user_team(id) == CS_TEAM_T ? "weapon_glock18" : "weapon_usp")
	frag16_give(id, name)
	give_item(id, "weapon_hegrenade")
	give_item(id, "weapon_flashbang")
	give_item(id, "weapon_flashbang")
	if (g_Primary[id] >= 0) {
		formatex(name, charsmax(name), "weapon_%s", DM_PRIMARY[g_Primary[id]])
		frag16_give(id, name)
	}
	engclient_cmd(id, name)
}

// csdm_guns <primary> <pistol>: the web HUD's choice. Soon after a spawn it replaces the guns at once.
public cmd_guns(id)
{
	new primaryName[16], pistolName[16]
	read_argv(1, primaryName, charsmax(primaryName))
	read_argv(2, pistolName, charsmax(pistolName))
	new primary = dm_primary(primaryName), pistol = dm_pistol(pistolName)
	if (primary == -2 || pistol == -2) {
		console_print(id, "Usage: csdm_guns <primary or -> <pistol or ->")
		return PLUGIN_HANDLED
	}
	choose(id, primary, pistol)
	return PLUGIN_HANDLED
}

choose(id, primary, pistol)
{
	g_Primary[id] = primary
	g_Pistol[id] = pistol
	g_Chosen[id] = true
	if (is_user_alive(id) && get_gametime() - g_SpawnedAt[id] < CHANGE_SECONDS) arm(id)
}

send(id, slot, value)
{
	frag16_send_slot(id, g_MsgStatusValue, slot, value)
}

// ---- The regular game's menus ----

public cmd_menu(id)
{
	show_choice(id)
	return PLUGIN_HANDLED
}

show_choice(id)
{
	if (!g_Chosen[id]) {
		show_primary(id)
		return
	}
	new menu = menu_create("Guns", "choice_picked")
	menu_additem(menu, "New guns")
	menu_additem(menu, "Same guns")
	menu_additem(menu, "Same guns, don't ask again")
	menu_display(id, menu)
}

public choice_picked(id, menu, item)
{
	menu_destroy(menu)
	switch (item) {
		case 0: show_primary(id)
		case 2: g_Ask[id] = false
	}
	return PLUGIN_HANDLED
}

show_primary(id)
{
	new menu = menu_create("Primary weapon", "primary_picked")
	for (new i = 0; i < sizeof(DM_PRIMARY_NAMES); i++) menu_additem(menu, DM_PRIMARY_NAMES[i])
	menu_display(id, menu)
}

public primary_picked(id, menu, item)
{
	menu_destroy(menu)
	if (item < 0) return PLUGIN_HANDLED
	g_Picked[id] = item
	new pistols = menu_create("Pistol", "pistol_picked")
	for (new i = 0; i < sizeof(DM_PISTOL_NAMES); i++) menu_additem(pistols, DM_PISTOL_NAMES[i])
	menu_display(id, pistols)
	return PLUGIN_HANDLED
}

public pistol_picked(id, menu, item)
{
	menu_destroy(menu)
	if (item >= 0) choose(id, g_Picked[id], item)
	return PLUGIN_HANDLED
}
