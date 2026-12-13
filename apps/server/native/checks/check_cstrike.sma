// CStrike natives on the Apple Silicon runtime, which reach the game through the ReGameDLL API and gamedata. A fake
// client joins, and the natives must read the money and team the game gave it, as Zombie Plague uses them.
#include <amxmodx>
#include <fakemeta>
#include <cstrike>
#include "check.inc"

new g_Bot

public plugin_init()
{
	register_plugin("Check: cstrike", "1.0", "Frag16 Server")
	check_expect("cstrike player money from the game")
	check_expect("cstrike player team from the game")
	check_expect("cstrike player money set")
	check_expect("cstrike backpack ammo set")
	check_expect("cstrike night vision set")
	check_expect("cstrike weapon id from the game")
	check_expect("cstrike weapon ammo set")
}

public plugin_cfg()
{
	// Weapons need no player: CKnife::Spawn sets m_iId.
	new knife = spawn_weapon("weapon_knife")
	check_int("cstrike weapon id from the game", cs_get_weapon_id(knife), CSW_KNIFE)
	engfunc(EngFunc_RemoveEntity, knife)
	new rifle = spawn_weapon("weapon_ak47")
	cs_set_weapon_ammo(rifle, 17)
	check_int("cstrike weapon ammo set", cs_get_weapon_ammo(rifle), 17)
	engfunc(EngFunc_RemoveEntity, rifle)

	// Players join after the first frames.
	set_task(1.0, "join")
}

public join()
{
	g_Bot = engfunc(EngFunc_CreateFakeClient, "Frag16 Server check")
	if (!g_Bot) {
		check_fail("cstrike player money from the game", "could not create a fake client")
		return
	}
	// As bot plugins do: the game builds its player, which clears the fake client flag, so it is set again. The next
	// userinfo change then makes AMX Mod X count the client. Xash applies that change on the next frame.
	new reject[128]
	dllfunc(DLLFunc_ClientConnect, g_Bot, "Frag16 Server check", "127.0.0.1", reject)
	dllfunc(DLLFunc_ClientPutInServer, g_Bot)
	set_pev(g_Bot, pev_flags, pev(g_Bot, pev_flags) | FL_FAKECLIENT)
	set_user_info(g_Bot, "model", "gign")
	set_task(0.5, "joined")
}

public joined()
{
	if (!is_user_connected(g_Bot)) {
		check_fail("cstrike player money from the game", "AMX Mod X did not see the fake client %d", g_Bot)
		return
	}

	// ClientPutInServer gives a joining player mp_startmoney.
	check_int("cstrike player money from the game", cs_get_user_money(g_Bot), get_cvar_num("mp_startmoney"))
	// The game's jointeam command sets the team.
	engclient_cmd(g_Bot, "jointeam", "1")
	check_int("cstrike player team from the game", _:cs_get_user_team(g_Bot), _:CS_TEAM_T)

	cs_set_user_money(g_Bot, 1234, 0)
	check_int("cstrike player money set", cs_get_user_money(g_Bot), 1234)
	cs_set_user_bpammo(g_Bot, CSW_AK47, 61)
	check_int("cstrike backpack ammo set", cs_get_user_bpammo(g_Bot, CSW_AK47), 61)
	cs_set_user_nvg(g_Bot, 1)
	check_int("cstrike night vision set", cs_get_user_nvg(g_Bot), 1)
}

spawn_weapon(const classname[])
{
	new ent = engfunc(EngFunc_CreateNamedEntity, engfunc(EngFunc_AllocString, classname))
	dllfunc(DLLFunc_Spawn, ent)
	return ent
}
