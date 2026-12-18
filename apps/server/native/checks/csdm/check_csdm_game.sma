// CSDM (plugins/frag16_csdm.sma) in a server of its own, installed as Frag16 Server installs it, free for all as it is
// unless the host chooses teams. Two fake clients join the same team, the first with the web HUD, and are still
// enemies. The game's deathmatch settings must win over server.cfg's rules. The web HUD's choice of guns must arm the
// player at once, and after a death the player must come back a second later with the same guns, protected for a
// while, away from the other player, with the web HUD told of each step. Nothing can be bought, even with a buy time
// set, as Frag16 Server's Settings tab may send one.
#include <amxmodx>
#include <cstrike>
#include <fakemeta>
#include <fun>
#include "check.inc"
#include "check_game.inc"
#include "frag16_spawns.inc"

// frag16_csdm.sma's StatusValue slots.
#define SLOT_SPAWN 54
#define SLOT_PROTECT 55
#define SLOT_RESPAWN 56
#define SLOT_FREE_FOR_ALL 137

new g_Web
new g_Other
// The web player's slots, from SLOT_SPAWN, as last sent.
new g_Slots[3]
new g_FreeForAll
new g_SpawnsBefore
// After the death: the protection came on, and then went off.
new bool:g_Dead
new bool:g_Protected
new bool:g_Unprotected

public plugin_init()
{
	register_plugin("Check: CSDM game", "1.0", "Frag16 Server")
	check_expect("csdm plugins run")
	check_expect("csdm skips grenade drop plugin")
	check_expect("csdm disables grenade drops on death")
	check_expect("csdm turns on the game's deathmatch")
	check_expect("csdm is free for all")
	check_expect("csdm reports free for all to the scoreboard")
	check_expect("csdm gives the chosen guns at once")
	check_expect("csdm tells the web hud the wait to come back")
	check_expect("csdm brings players back with the same guns")
	check_expect("csdm brings players back away from the others")
	check_expect("csdm tells the web hud of each spawn")
	check_expect("csdm protection ends")
	check_expect("csdm refuses buys")
	check_bots_init()
	register_message(get_user_msgid("StatusValue"), "status_value")
}

public plugin_cfg()
{
	check_plugins_run("csdm plugins run")
	set_task(1.0, "join")
}

public join()
{
	check_int("csdm skips grenade drop plugin", is_plugin_loaded("nadedrop.amxx", true), -1)
	check_int("csdm disables grenade drops on death", get_cvar_num("mp_nadedrops"), 0)
	g_Web = check_add_bot("Frag16 Server web")
	g_Other = check_add_bot("Frag16 Server other")
	if (!g_Web || !g_Other) {
		check_fail("csdm gives the chosen guns at once", "could not create the fake clients")
		return
	}
	set_user_info(g_Web, "_hud", "web")
	set_task(0.5, "teams")
}

public teams()
{
	// Teammates, but enemies in free for all.
	check_join(g_Web, "1")
	check_join(g_Other, "1")
	set_task(3.0, "choose")
}

public status_value(msg_id, msg_dest, id)
{
	new slot = get_msg_arg_int(1)
	if (id == g_Web && slot == SLOT_FREE_FOR_ALL) g_FreeForAll = get_msg_arg_int(2)
	if (id != g_Web || slot < SLOT_SPAWN || slot > SLOT_RESPAWN) return
	new value = get_msg_arg_int(2)
	g_Slots[slot - SLOT_SPAWN] = value
	if (g_Dead && slot == SLOT_PROTECT) {
		if (value) g_Protected = true
		else if (g_Protected) g_Unprotected = true
	}
}

public choose()
{
	check_spawn(g_Web)
	check_spawn(g_Other)
	// server.cfg sets the Settings tab's freeze and buy times; the mode's own must win.
	new infinite = get_cvar_num("mp_round_infinite"), respawn = get_cvar_num("mp_forcerespawn")
	new Float:freeze = get_cvar_float("mp_freezetime"), Float:buy = get_cvar_float("mp_buytime")
	if (infinite == 1 && respawn == 1 && freeze == 0.0 && buy == 0.0) check_pass("csdm turns on the game's deathmatch")
	else check_fail("csdm turns on the game's deathmatch", "mp_round_infinite %d, mp_forcerespawn %d, mp_freezetime %f, mp_buytime %f", infinite, respawn, freeze, buy)
	check_int("csdm is free for all", get_cvar_num("mp_freeforall"), 1)
	check_int("csdm reports free for all to the scoreboard", g_FreeForAll, 1)

	// As the web HUD sends it. engclient_cmd would pass plugins by.
	amxclient_cmd(g_Web, "csdm_guns", "ak47", "deagle")
	new problem[64]
	if (armed(g_Web, problem, charsmax(problem))) check_pass("csdm gives the chosen guns at once")
	else check_fail("csdm gives the chosen guns at once", problem)
	set_task(1.0, "kill")
}

public kill()
{
	g_SpawnsBefore = g_Slots[SLOT_SPAWN - SLOT_SPAWN]
	g_Dead = true
	if (!check_kill(g_Web, g_Other)) {
		check_fail("csdm tells the web hud the wait to come back", "the player did not die")
		return
	}
	check_int("csdm tells the web hud the wait to come back", g_Slots[SLOT_RESPAWN - SLOT_SPAWN], 1)
	// A second's wait, after the game's death animation.
	set_task(3.0, "back")
}

public back()
{
	new problem[64]
	if (armed(g_Web, problem, charsmax(problem))) check_pass("csdm brings players back with the same guns")
	else check_fail("csdm brings players back with the same guns", problem)
	// The game would bring the player back at their team's spawns, beside the other player.
	new Float:web[3], Float:other[3]
	pev(g_Web, pev_origin, web)
	pev(g_Other, pev_origin, other)
	new Float:distance = get_distance_f(web, other)
	if (distance >= SPAWN_CLEAR) check_pass("csdm brings players back away from the others")
	else check_fail("csdm brings players back away from the others", "%.0f units apart", distance)
	new spawns = g_Slots[SLOT_SPAWN - SLOT_SPAWN], wait = g_Slots[SLOT_RESPAWN - SLOT_SPAWN]
	if (spawns != g_SpawnsBefore && g_Protected && wait == 0) check_pass("csdm tells the web hud of each spawn")
	else check_fail("csdm tells the web hud of each spawn", "spawn %d (was %d), protected %d, wait %d", spawns, g_SpawnsBefore, g_Protected, wait)

	set_cvar_float("mp_buytime", 5.0)
	set_cvar_num("mp_buy_anywhere", 1)
	cs_set_user_money(g_Web, 16000, 0)
	// The protection lasts two seconds; the buy zone takes the player's next frames.
	set_task(2.5, "buy")
}

public buy()
{
	if (g_Unprotected) check_pass("csdm protection ends")
	else check_fail("csdm protection ends", "protected %d, now %d", g_Protected, g_Slots[SLOT_PROTECT - SLOT_SPAWN])
	if (!cs_get_user_buyzone(g_Web)) {
		check_fail("csdm refuses buys", "the player is not in a buy zone")
		return
	}
	engclient_cmd(g_Web, "galil")
	new money = cs_get_user_money(g_Web)
	if (!user_has_weapon(g_Web, CSW_GALIL) && money == 16000) check_pass("csdm refuses buys")
	else check_fail("csdm refuses buys", "galil %d, money %d", user_has_weapon(g_Web, CSW_GALIL), money)
}

// The chosen guns with a full backpack, the knife, a grenade and two flashbangs, and full armour.
bool:armed(id, problem[], length)
{
	if (!is_user_alive(id)) formatex(problem, length, "the player is dead")
	else if (!user_has_weapon(id, CSW_AK47) || !user_has_weapon(id, CSW_DEAGLE)) formatex(problem, length, "no AK-47 and Desert Eagle")
	else if (user_has_weapon(id, CSW_GLOCK18)) formatex(problem, length, "the Glock stayed")
	else if (!user_has_weapon(id, CSW_KNIFE) || !user_has_weapon(id, CSW_HEGRENADE)) formatex(problem, length, "no knife or grenade")
	else if (cs_get_user_bpammo(id, CSW_FLASHBANG) != 2) formatex(problem, length, "%d flashbangs", cs_get_user_bpammo(id, CSW_FLASHBANG))
	else if (cs_get_user_bpammo(id, CSW_AK47) != 90) formatex(problem, length, "%d AK-47 rounds in the backpack", cs_get_user_bpammo(id, CSW_AK47))
	else if (get_user_armor(id) != 100) formatex(problem, length, "armour %d", get_user_armor(id))
	else return true
	return false
}
