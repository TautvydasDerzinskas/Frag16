// GunGame (plugins/frag16_gungame.sma) in a server of its own, installed as Frag16 Server installs it. Two fake clients
// join opposite teams, the first with the web HUD. The game's deathmatch settings must win over server.cfg's rules.
// Everyone starts on the first level's weapon; two kills with it move the killer up a level, and a knife kill steals
// one. The web HUD hears its player's level and the leader. Nothing can be bought, even with a buy time set, as Frag16
// Server's Settings tab may send one.
#include <amxmodx>
#include <cstrike>
#include <fakemeta>
#include <fun>
#include "check.inc"
#include "check_game.inc"

// frag16_gungame.sma's StatusValue slots.
enum
{
	SLOT_LEVEL = 45,
	SLOT_LEVELS,
	SLOT_KILLS,
	SLOT_NEED,
	SLOT_WEAPON,
	SLOT_NEXT,
	SLOT_LEADER,
	SLOT_LEADER_LEVEL,
	SLOT_WINNER,
	SLOT_END
}

new g_Web
new g_Killer
new g_Scores[33]
// The web player's slots, from SLOT_LEVEL, as last sent.
new g_Slots[SLOT_END - SLOT_LEVEL]

public plugin_init()
{
	register_plugin("Check: GunGame game", "1.0", "Frag16 Server")
	check_expect("gungame plugins run")
	check_expect("gungame turns on the game's deathmatch")
	check_expect("gungame starts on the first level")
	check_expect("gungame tells the web hud the level")
	check_expect("gungame brings players back")
	check_expect("gungame restores the level card on respawn")
	check_expect("gungame moves a player up after two kills")
	check_expect("gungame tells the web hud the leader")
	check_expect("gungame ranks both players on TAB")
	check_expect("gungame drops spectators from TAB and the lead")
	check_expect("gungame knife kill steals a level")
	check_expect("gungame refuses buys")
	check_bots_init()
	register_message(get_user_msgid("StatusValue"), "status_value")
}

public plugin_cfg()
{
	check_plugins_run("gungame plugins run")
	set_task(1.0, "join")
}

public join()
{
	g_Web = check_add_bot("Frag16 Server web")
	g_Killer = check_add_bot("Frag16 Server killer")
	if (!g_Web || !g_Killer) {
		check_fail("gungame starts on the first level", "could not create the fake clients")
		return
	}
	set_user_info(g_Web, "_hud", "web")
	set_task(0.5, "teams")
}

public teams()
{
	// Simulate joining without the pre-spawn update. The first spawn must include the ladder length.
	arrayset(g_Slots, -1, sizeof g_Slots)
	check_join(g_Web, "1")
	check_join(g_Killer, "2")
	set_task(3.0, "start")
}

public status_value(msg_id, msg_dest, id)
{
	new slot = get_msg_arg_int(1)
	if (id == g_Web && slot > 104 && slot <= 136) g_Scores[slot - 104] = get_msg_arg_int(2)
	if (id == g_Web && slot >= SLOT_LEVEL && slot < SLOT_END) g_Slots[slot - SLOT_LEVEL] = get_msg_arg_int(2)
}

public start()
{
	check_spawn(g_Web)
	check_spawn(g_Killer)
	// server.cfg sets the Settings tab's freeze and buy times; the mode's own must win.
	new infinite = get_cvar_num("mp_round_infinite"), respawn = get_cvar_num("mp_forcerespawn")
	new Float:freeze = get_cvar_float("mp_freezetime"), Float:buy = get_cvar_float("mp_buytime")
	if (infinite == 1 && respawn == 1 && freeze == 0.0 && buy == 0.0) check_pass("gungame turns on the game's deathmatch")
	else check_fail("gungame turns on the game's deathmatch", "mp_round_infinite %d, mp_forcerespawn %d, mp_freezetime %f, mp_buytime %f", infinite, respawn, freeze, buy)

	// A counter-terrorist would start with a USP: the Glock is the first level's.
	if (holds(g_Killer, CSW_GLOCK18, CSW_USP) && holds(g_Web, CSW_GLOCK18, CSW_USP)) check_pass("gungame starts on the first level")
	else check_fail("gungame starts on the first level", "glock %d and %d, usp %d and %d", user_has_weapon(g_Killer, CSW_GLOCK18),
		user_has_weapon(g_Web, CSW_GLOCK18), user_has_weapon(g_Killer, CSW_USP), user_has_weapon(g_Web, CSW_USP))
	set_task(0.5, "first_kill")
}

check_card(const name[])
{
	// Level 1 of 23, no kills of the 2 it needs, on the Glock with the USP next.
	new level = g_Slots[SLOT_LEVEL - SLOT_LEVEL], levels = g_Slots[SLOT_LEVELS - SLOT_LEVEL]
	new kills = g_Slots[SLOT_KILLS - SLOT_LEVEL], need = g_Slots[SLOT_NEED - SLOT_LEVEL]
	new weapon = g_Slots[SLOT_WEAPON - SLOT_LEVEL], next = g_Slots[SLOT_NEXT - SLOT_LEVEL]
	if (level == 1 && levels == 23 && kills == 0 && need == 2 && weapon == CSW_GLOCK18 && next == CSW_USP)
		check_pass(name)
	else check_fail(name, "level %d of %d, %d of %d kills, weapon %d, next %d", level, levels, kills, need, weapon, next)
}

public first_kill()
{
	check_card("gungame tells the web hud the level")

	// Forget the whole card. This player stays on level one, so deltas alone can't restore it.
	arrayset(g_Slots, -1, sizeof g_Slots)
	if (!check_kill(g_Web, g_Killer)) {
		check_fail("gungame moves a player up after two kills", "the first kill did not take")
		return
	}
	// A second's wait, after the game's death animation.
	set_task(3.0, "second_kill")
}

public second_kill()
{
	check_card("gungame restores the level card on respawn")
	if (is_user_alive(g_Web)) check_pass("gungame brings players back")
	else {
		check_fail("gungame brings players back", "the player is still dead")
		check_spawn(g_Web)
	}
	if (!check_kill(g_Web, g_Killer)) {
		check_fail("gungame moves a player up after two kills", "the second kill did not take")
		return
	}
	// The killer moves up at once: the USP in hand, the Glock gone.
	if (holds(g_Killer, CSW_USP, CSW_GLOCK18)) check_pass("gungame moves a player up after two kills")
	else check_fail("gungame moves a player up after two kills", "usp %d, glock %d", user_has_weapon(g_Killer, CSW_USP), user_has_weapon(g_Killer, CSW_GLOCK18))
	engclient_cmd(g_Killer, "weapon_knife")
	set_task(3.0, "knife_kill")
}

public knife_kill()
{
	// The web HUD hears of the new leader within a quarter of a second.
	check_int("gungame tells the web hud the leader", g_Slots[SLOT_LEADER - SLOT_LEVEL] * 100 + g_Slots[SLOT_LEADER_LEVEL - SLOT_LEVEL], g_Killer * 100 + 2)
	if (g_Scores[g_Killer] == ((2 << 10) | (CSW_USP << 5)) && g_Scores[g_Web] == ((1 << 10) | (CSW_GLOCK18 << 5) | 1))
		check_pass("gungame ranks both players on TAB")
	else check_fail("gungame ranks both players on TAB", "got %d and %d", g_Scores[g_Killer], g_Scores[g_Web])
	check_spawn(g_Web)
	if (!check_kill(g_Web, g_Killer)) {
		check_fail("gungame knife kill steals a level", "the knife kill did not take")
		return
	}
	// Level 3, the P228.
	if (holds(g_Killer, CSW_P228, CSW_USP)) check_pass("gungame knife kill steals a level")
	else check_fail("gungame knife kill steals a level", "p228 %d, usp %d", user_has_weapon(g_Killer, CSW_P228), user_has_weapon(g_Killer, CSW_USP))

	set_cvar_float("mp_buytime", 5.0)
	set_cvar_num("mp_buy_anywhere", 1)
	cs_set_user_money(g_Killer, 16000, 0)
	// The buy zone takes the player's next frames.
	set_task(0.5, "buy")
}

public buy()
{
	if (!cs_get_user_buyzone(g_Killer)) {
		check_fail("gungame refuses buys", "the player is not in a buy zone")
		return
	}
	engclient_cmd(g_Killer, "m4a1")
	new money = cs_get_user_money(g_Killer)
	if (!user_has_weapon(g_Killer, CSW_M4A1) && money == 16000) check_pass("gungame refuses buys")
	else check_fail("gungame refuses buys", "m4a1 %d, money %d", user_has_weapon(g_Killer, CSW_M4A1), money)
	cs_set_user_team(g_Killer, CS_TEAM_SPECTATOR)
	set_task(0.75, "check_spectator")
}

public check_spectator()
{
	new leader = g_Slots[SLOT_LEADER - SLOT_LEVEL]
	if (leader == g_Web && !g_Scores[g_Killer] && g_Scores[g_Web] == ((1 << 10) | (CSW_GLOCK18 << 5)))
		check_pass("gungame drops spectators from TAB and the lead")
	else check_fail("gungame drops spectators from TAB and the lead", "leader %d, scores %d and %d", leader, g_Scores[g_Killer], g_Scores[g_Web])
}

// The player has the knife and this weapon, and not that one.
bool:holds(id, weapon, without)
{
	return is_user_alive(id) && user_has_weapon(id, CSW_KNIFE) && user_has_weapon(id, weapon) && !user_has_weapon(id, without)
}
