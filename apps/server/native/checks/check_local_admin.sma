// Players on the server's own computer (plugins/frag16_admin.sma), with a player who joined before Frag16 Server wrote
// the computer's addresses: oa_local makes them an admin at once, taking their role away works, and turning the switch
// off takes it too. They are a fake client that the admin plugin then takes for a person, as in check_admin_idle.
#include <amxmodx>
#include <amxmisc>
#include <fakemeta>
#include "check.inc"
#include "frag16_admin.inc"

new const NAMES[][] = {
	"a local player is no admin before the switch",
	"the switch makes a connected local player an admin",
	"a local admin's role can be taken away",
	"the switch gives it back",
	"a local admin can be made a moderator",
	"switched off, a local player is no admin"
}
new g_Player, g_Step, g_Hosts[128]

public plugin_init()
{
	register_plugin("Check: local admins", "1.0", "Frag16 Server")
	for (new i = 0; i < sizeof(NAMES); i++)
		check_expect(NAMES[i])
}

public plugin_cfg()
{
	get_datadir(g_Hosts, charsmax(g_Hosts))
	add(g_Hosts, charsmax(g_Hosts), "/frag16_hosts.ini")
	delete_file(g_Hosts)
	set_task(1.5, "join")
}

public join()
{
	new const name[] = "Local player"
	new reject[128]
	g_Player = engfunc(EngFunc_CreateFakeClient, name)
	if (g_Player) {
		dllfunc(DLLFunc_ClientConnect, g_Player, name, "127.0.0.1", reject)
		dllfunc(DLLFunc_ClientPutInServer, g_Player)
		set_pev(g_Player, pev_flags, pev(g_Player, pev_flags) | FL_FAKECLIENT)
		set_user_info(g_Player, "model", "gign")
	}
	set_task(0.5, "next", _, _, _, "a", sizeof(NAMES))
}

// Each step reads what the last one's command did, then sends the next.
public next()
{
	if (!g_Player || !is_user_connected(g_Player)) {
		check_fail(NAMES[g_Step++], "the player isn't connected")
		return
	}
	new const ROLES[] = { OA_NONE, OA_ADMIN, OA_NONE, OA_ADMIN, OA_MODERATOR, OA_NONE }
	new want = read_flags(OA_ROLE_FLAGS[ROLES[g_Step]]), userid = get_user_userid(g_Player)
	// Without a role a player has no flags, or only the one for ordinary users.
	check_int(NAMES[g_Step], get_user_flags(g_Player) & ~ADMIN_USER, want & ~ADMIN_USER)
	switch (g_Step++) {
		case 0: {
			set_pev(g_Player, pev_flags, pev(g_Player, pev_flags) & ~FL_FAKECLIENT)
			write_file(g_Hosts, "127.0.0.1")
			server_cmd("oa_local 1")
		}
		case 1: server_cmd("oa_revoke %d", userid)
		case 2: server_cmd("oa_local 1")
		case 3: server_cmd("oa_grant %d moderator", userid)
		case 4: {
			server_cmd("oa_revoke %d", userid)
			server_cmd("oa_local 0")
		}
		case 5: {
			delete_file(g_Hosts)
			server_cmd("kick #%d", userid)
		}
	}
}
