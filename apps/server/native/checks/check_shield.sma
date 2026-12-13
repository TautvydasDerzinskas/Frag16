// Frag16 Server's shield rule (plugins/frag16_rules.sma). Frag16 Server saves it off by default and sets frag16_shield
// in amxx.cfg. A counter-terrorist with money tries to buy the shield with it off, which must fail, and then with it
// on, which must work, so the first failure is the rule's and not the game's.
#include <amxmodx>
#include <fakemeta>
#include <cstrike>
#include "check.inc"

new g_Bot

public plugin_init()
{
	register_plugin("Check: shield", "1.0", "Frag16 Server")
	check_expect("shield rule read from amxx.cfg")
	check_expect("shield purchase blocked while off")
	check_expect("shield purchase allowed while on")
}

// AMX Mod X queues amxx.cfg after plugin_cfg; this runs once it has.
public OnConfigsExecuted()
{
	check_int("shield rule read from amxx.cfg", get_cvar_num("frag16_shield"), 0)
	set_task(1.5, "join")
}

public join()
{
	g_Bot = engfunc(EngFunc_CreateFakeClient, "Frag16 Server shield")
	if (!g_Bot) {
		check_fail("shield purchase blocked while off", "could not create a fake client")
		return
	}
	// As check_cstrike.sma joins its client.
	new reject[128]
	dllfunc(DLLFunc_ClientConnect, g_Bot, "Frag16 Server shield", "127.0.0.1", reject)
	dllfunc(DLLFunc_ClientPutInServer, g_Bot)
	set_pev(g_Bot, pev_flags, pev(g_Bot, pev_flags) | FL_FAKECLIENT)
	set_user_info(g_Bot, "model", "gign")
	set_task(0.5, "pick_team")
}

public pick_team()
{
	engclient_cmd(g_Bot, "jointeam", "2")
	engclient_cmd(g_Bot, "joinclass", "1")
	set_task(0.5, "buy")
}

public buy()
{
	if (cs_get_user_team(g_Bot) != CS_TEAM_CT) {
		check_fail("shield purchase blocked while off", "the fake client is on team %d, not the counter-terrorists", _:cs_get_user_team(g_Bot))
		return
	}
	// A player who joins mid-round waits for the next one; this one is needed now.
	if (!is_user_alive(g_Bot)) cs_user_spawn(g_Bot)
	if (!is_user_alive(g_Bot)) {
		check_fail("shield purchase blocked while off", "the fake client did not spawn")
		return
	}
	// The game lets a player buy when a frame of theirs finds them in a buy zone, which mp_buy_anywhere makes
	// everywhere. A fake client runs no frames of its own, so two are run here.
	set_cvar_num("mp_buy_anywhere", 1)
	new Float:angles[3]
	for (new frame = 0; frame < 2; frame++) engfunc(EngFunc_RunPlayerMove, g_Bot, angles, 0.0, 0.0, 0.0, 0, 0, 10)
	if (!cs_get_user_buyzone(g_Bot)) {
		check_fail("shield purchase blocked while off", "the fake client is not in a buy zone")
		return
	}
	cs_set_user_money(g_Bot, 16000, 0)
	engclient_cmd(g_Bot, "shield")
	check_int("shield purchase blocked while off", cs_get_user_shield(g_Bot), 0)

	set_cvar_num("frag16_shield", 1)
	engclient_cmd(g_Bot, "shield")
	check_int("shield purchase allowed while on", cs_get_user_shield(g_Bot), 1)
}
