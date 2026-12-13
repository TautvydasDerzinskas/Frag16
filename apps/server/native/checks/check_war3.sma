// War3FT's game calls (native/war3.cpp, native/war3_game.cpp): the core calls CBasePlayer methods compiled from the game
// library's own ReGameDLL headers, in place of the 32-bit player offsets upstream War3FT writes. A fake client joins,
// gets money through the game's own AddAccount, which the CStrike module reads back, has no shield, is respawned by the
// game, and has its model set and then reset by it.
#include <amxmodx>
#include <fakemeta>
#include <cstrike>
#include "check.inc"

native frag16_war3_enable()
native frag16_war3_account(id, delta, show)
native frag16_war3_respawn(id)
native frag16_war3_shield(id)
native frag16_war3_model(id, const model[])

new g_Bot

public plugin_init()
{
	register_plugin("Check: War3FT", "1.0", "Frag16 Server")
	check_expect("War3FT fits the game library")
	check_expect("War3FT adds money through the game")
	check_expect("War3FT reads the shield from the game")
	check_expect("War3FT respawns a player through the game")
	check_expect("War3FT sets a player's model")
	check_expect("War3FT resets a player's model through the game")
}

public plugin_cfg()
{
	check_int("War3FT fits the game library", frag16_war3_enable(), 1)
	set_task(2.0, "join")
}

public join()
{
	g_Bot = engfunc(EngFunc_CreateFakeClient, "Frag16 Server war3")
	if (!g_Bot) {
		check_fail("War3FT adds money through the game", "could not create a fake client")
		return
	}
	// As check_cstrike.sma joins its client.
	new reject[128]
	dllfunc(DLLFunc_ClientConnect, g_Bot, "Frag16 Server war3", "127.0.0.1", reject)
	dllfunc(DLLFunc_ClientPutInServer, g_Bot)
	set_pev(g_Bot, pev_flags, pev(g_Bot, pev_flags) | FL_FAKECLIENT)
	set_task(0.5, "calls")
}

public calls()
{
	cs_set_user_money(g_Bot, 1000, 0)
	frag16_war3_account(g_Bot, 250, 0)
	check_int("War3FT adds money through the game", cs_get_user_money(g_Bot), 1250)
	check_int("War3FT reads the shield from the game", frag16_war3_shield(g_Bot), 0)

	// A player on a team who is not alive comes back from RoundRespawn alive.
	cs_set_user_team(g_Bot, CS_TEAM_T)
	set_pev(g_Bot, pev_deadflag, DEAD_DEAD)
	set_pev(g_Bot, pev_health, 0.0)
	frag16_war3_respawn(g_Bot)
	check_int("War3FT respawns a player through the game", is_user_alive(g_Bot), 1)

	new model[32]
	frag16_war3_model(g_Bot, "frag16")
	get_user_info(g_Bot, "model", model, charsmax(model))
	check_string("War3FT sets a player's model", model, "frag16")
	// The game gives a terrorist back one of the terrorist models.
	frag16_war3_model(g_Bot, "")
	get_user_info(g_Bot, "model", model, charsmax(model))
	if (model[0] != EOS && !equal(model, "frag16"))
		check_pass("War3FT resets a player's model through the game")
	else
		check_fail("War3FT resets a player's model through the game", "model is ^"%s^"", model)
}
