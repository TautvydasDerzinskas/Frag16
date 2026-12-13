// War3FT's game calls (native/war3.cpp): the core finds the game library Metamod loaded and calls CBasePlayer methods
// in it, in place of the 32-bit player offsets upstream War3FT writes. A fake client joins, then gets money through
// the game's own AddAccount, which the CStrike module reads back, and has no shield.
#include <amxmodx>
#include <fakemeta>
#include <cstrike>
#include "check.inc"

native outpost_war3_enable()
native outpost_war3_account(id, delta, show)
native outpost_war3_shield(id)

new g_Bot

public plugin_init()
{
	register_plugin("Check: War3FT", "1.0", "Outpost")
	check_expect("War3FT finds the game library")
	check_expect("War3FT adds money through the game")
	check_expect("War3FT reads the shield from the game")
}

public plugin_cfg()
{
	check_int("War3FT finds the game library", outpost_war3_enable(), 1)
	set_task(2.0, "join")
}

public join()
{
	g_Bot = engfunc(EngFunc_CreateFakeClient, "Outpost war3")
	if (!g_Bot) {
		check_fail("War3FT adds money through the game", "could not create a fake client")
		return
	}
	// As check_cstrike.sma joins its client.
	new reject[128]
	dllfunc(DLLFunc_ClientConnect, g_Bot, "Outpost war3", "127.0.0.1", reject)
	dllfunc(DLLFunc_ClientPutInServer, g_Bot)
	set_pev(g_Bot, pev_flags, pev(g_Bot, pev_flags) | FL_FAKECLIENT)
	set_task(0.5, "calls")
}

public calls()
{
	cs_set_user_money(g_Bot, 1000, 0)
	outpost_war3_account(g_Bot, 250, 0)
	check_int("War3FT adds money through the game", cs_get_user_money(g_Bot), 1250)
	check_int("War3FT reads the shield from the game", outpost_war3_shield(g_Bot), 0)
}
