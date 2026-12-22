// Admins idle as long as they like (plugins/frag16_admin.sma): in a game with a short idle limit, two players stand
// still, one signed in as an admin with a name and password, as a desktop client does. The game kicks the other one and
// leaves the admin. They are fake clients that AMX Mod X counts as bots (so the admin plugin gives the admin its role)
// and the game then takes for people, as it kicks only people for idling.
#include <amxmodx>
#include <fakemeta>
#include "check.inc"

// Seconds a player may stand still, and how long the check watches: past two of the game's idle checks, 5 s apart.
#define IDLE_LIMIT 4.0
#define WATCH 14.0
#define TASK_STAND 4711

new const ADMIN_NAME[] = "Idle admin"
new const PLAYER_NAME[] = "Idle player"
new const PASSWORD[] = "stand-still"
new g_Admin, g_Player, bool:g_AdminKicked, bool:g_PlayerKicked

public plugin_precache()
{
	// ReGameDLL reads the limit as it sets up the game rules, which comes after this and before plugin_init.
	set_cvar_float("mp_autokick_timeout", IDLE_LIMIT)
}

public plugin_init()
{
	register_plugin("Check: idle admins", "1.0", "Frag16 Server")
	check_expect("an idle player is kicked")
	check_expect("an idle admin stays")
	// The game logs its idle kick: "Idle player<3><BOT><>" triggered "Game_idle_kick" (auto). The engine drops a fake
	// client without telling AMX Mod X, so client_disconnected doesn't see it go.
	register_logevent("idle_kick", 4, "1=triggered", "2=Game_idle_kick")
}

public plugin_cfg()
{
	new hashed[65]
	hash_string(PASSWORD, Hash_Sha256, hashed, charsmax(hashed))
	server_cmd("oa_password ^"%s^" %s admin", ADMIN_NAME, hashed)
	set_task(1.5, "join")
}

public join()
{
	// The idle kick goes with mp_autokick, which server.cfg sets from Frag16 Server's rules.
	set_cvar_num("mp_autokick", 1)
	g_Admin = fake_player(ADMIN_NAME, PASSWORD)
	g_Player = fake_player(PLAYER_NAME, "")
	if (!g_Admin || !g_Player) {
		check_fail("an idle player is kicked", "no slot for the players")
		check_fail("an idle admin stays", "no slot for the players")
		return
	}
	set_task(0.5, "counted")
}

public counted()
{
	if (!is_user_connected(g_Admin) || !is_user_connected(g_Player)) {
		check_fail("an idle player is kicked", "AMX Mod X did not see the players")
		check_fail("an idle admin stays", "AMX Mod X did not see the players")
		return
	}
	// People from here on, for the game.
	for (new i = 0; i < 2; i++) {
		new id = i ? g_Player : g_Admin
		set_pev(id, pev_flags, pev(id, pev_flags) & ~FL_FAKECLIENT)
	}
	set_task(0.1, "stand", TASK_STAND, _, _, "b")
	set_task(WATCH, "report")
}

fake_player(const name[], const password[])
{
	new id = engfunc(EngFunc_CreateFakeClient, name)
	if (!id)
		return 0
	if (password[0])
		engfunc(EngFunc_SetClientKeyValue, id, engfunc(EngFunc_GetInfoKeyBuffer, id), "_pw", password)
	// As in check_cstrike: AMX Mod X counts a bot at its next userinfo change, which Xash applies on the next frame.
	// Another computer's address: check_local_admin, in the same server, makes players on this one admins.
	new reject[128]
	dllfunc(DLLFunc_ClientConnect, id, name, "192.0.2.1", reject)
	dllfunc(DLLFunc_ClientPutInServer, id)
	set_pev(id, pev_flags, pev(id, pev_flags) | FL_FAKECLIENT)
	set_user_info(id, "model", "gign")
	return id
}

// The game checks a player for idling as it runs their moves; these move nowhere and look nowhere new.
public stand()
{
	new Float:angles[3]
	if (!g_AdminKicked)
		engfunc(EngFunc_RunPlayerMove, g_Admin, angles, 0.0, 0.0, 0.0, 0, 0, 100)
	if (!g_PlayerKicked)
		engfunc(EngFunc_RunPlayerMove, g_Player, angles, 0.0, 0.0, 0.0, 0, 0, 100)
}

public idle_kick()
{
	new who[96], name[32]
	read_logargv(0, who, charsmax(who))
	parse_loguser(who, name, charsmax(name))
	if (equal(name, ADMIN_NAME))
		g_AdminKicked = true
	else if (equal(name, PLAYER_NAME))
		g_PlayerKicked = true
}

public report()
{
	remove_task(TASK_STAND)
	check_int("an idle player is kicked", _:g_PlayerKicked, 1)
	check_int("an idle admin stays", _:g_AdminKicked, 0)
	if (!g_AdminKicked)
		server_cmd("kick #%d", get_user_userid(g_Admin))
}
