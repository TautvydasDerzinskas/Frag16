// Players are told apart by name: Xash3D FWGS gives a player who takes a name already in the game, in any case, the
// next free number after it ("Twin (1)"), as it joins and when it changes name. Many web players pick the same name,
// and what's kept about a player without a browser secret or an ID (a vote kick's wait, a ban) goes by name, so Frag16
// Server counts on it. Three players join: two as Twin, one as TWIN. They are fake clients, as in check_admin_idle.
#include <amxmodx>
#include <fakemeta>
#include "check.inc"

new const NAMES[][] = { "Twin", "Twin", "TWIN" }
new const EXPECTED[][] = { "Twin", "Twin (1)", "TWIN (2)" }
new g_Players[sizeof(NAMES)]

public plugin_init()
{
	register_plugin("Check: player names", "1.0", "Frag16 Server")
	check_expect("a name in use gets a number")
	check_expect("names in use differ in case only")
	check_expect("a first player keeps their name")
}

public plugin_cfg()
{
	// After the other checks' players (check_admin_idle joins at 1.5 s).
	set_task(2.5, "join")
}

public join()
{
	for (new i = 0; i < sizeof(NAMES); i++) {
		g_Players[i] = fake_player(NAMES[i])
		if (!g_Players[i]) {
			check_fail("a name in use gets a number", "no slot for the players")
			check_fail("names in use differ in case only", "no slot for the players")
			check_fail("a first player keeps their name", "no slot for the players")
			leave()
			return
		}
	}
	set_task(0.5, "named")
}

fake_player(const name[])
{
	new id = engfunc(EngFunc_CreateFakeClient, name)
	if (!id)
		return 0
	// As in check_admin_idle: the game sets the player up, and AMX Mod X counts them at their next userinfo change.
	new reject[128]
	dllfunc(DLLFunc_ClientConnect, id, name, "127.0.0.1", reject)
	dllfunc(DLLFunc_ClientPutInServer, id)
	set_pev(id, pev_flags, pev(id, pev_flags) | FL_FAKECLIENT)
	set_user_info(id, "model", "gign")
	return id
}

public named()
{
	new names[sizeof(NAMES)][32]
	for (new i = 0; i < sizeof(NAMES); i++)
		pev(g_Players[i], pev_netname, names[i], charsmax(names[]))
	check_string("a first player keeps their name", names[0], EXPECTED[0])
	check_string("a name in use gets a number", names[1], EXPECTED[1])
	check_string("names in use differ in case only", names[2], EXPECTED[2])
	leave()
}

leave()
{
	for (new i = 0; i < sizeof(NAMES); i++) {
		if (g_Players[i])
			server_cmd("kick #%d", engfunc(EngFunc_GetPlayerUserId, g_Players[i]))
	}
}
